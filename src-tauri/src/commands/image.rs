pub mod images {
  use anyhow::{anyhow, Context, Result};
  use image::{codecs::jpeg::JpegEncoder, ExtendedColorType, ImageReader};
  use oxipng::{optimize, InFile, Options, OutFile};
  use rayon::prelude::*;
  use serde::Serialize;
  use std::{
    fs::File,
    io::{BufWriter, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
    time::Instant,
  };
  use tauri::Emitter;

  use crate::commands::run_blocking;

  #[derive(Debug, Clone, Copy, PartialEq)]
  enum OutputFormat {
    Jpeg,
    Png,
    Webp,
  }

  impl OutputFormat {
    fn extension(self) -> &'static str {
      match self {
        OutputFormat::Jpeg => "jpg",
        OutputFormat::Png => "png",
        OutputFormat::Webp => "webp",
      }
    }
  }

  /// Compresses one image into `destination` and returns the path written.
  /// PNG and WebP inputs stay in their format; every other image format is written as JPEG.
  /// The input format is detected from the file content, not its extension.
  pub fn compress(img_path: &str, destination: &str, quality: u8) -> Result<PathBuf> {
    let path = Path::new(img_path);
    let reader = ImageReader::open(path)
      .and_then(|r| r.with_guessed_format())
      .with_context(|| format!("Couldn't open {img_path}"))?;

    let format = match reader.format() {
      Some(image::ImageFormat::Png) => OutputFormat::Png,
      Some(image::ImageFormat::WebP) => OutputFormat::Webp,
      Some(_) => OutputFormat::Jpeg,
      None => return Err(anyhow!("{img_path} is not a supported image")),
    };

    let file_name = path
      .with_extension(format!("compression.{}", format.extension()))
      .file_name()
      .map(|name| name.to_owned())
      .with_context(|| format!("{img_path} has no file name"))?;
    let output_path = Path::new(destination).join(file_name);
    let create_output = || {
      File::create(&output_path)
        .with_context(|| format!("Couldn't write to {}", output_path.display()))
    };

    match format {
      OutputFormat::Png => {
        // oxipng reads the file itself, so the image is never decoded here.
        let output = OutFile::Path {
          path: Some(output_path.clone()),
          preserve_attrs: true,
        };
        let options = Options {
          force: true,
          ..Default::default()
        };
        optimize(&InFile::Path(path.to_path_buf()), &output, &options)
          .with_context(|| format!("Couldn't compress {img_path}"))?;
      }
      OutputFormat::Jpeg => {
        let img = reader
          .decode()
          .with_context(|| format!("Couldn't decode {img_path}"))?;
        // The JPEG encoder only accepts 8-bit RGB or grayscale, so drop alpha and extra depth.
        let rgb = img.to_rgb8();
        let mut encoder = JpegEncoder::new_with_quality(BufWriter::new(create_output()?), quality);
        encoder
          .encode(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            ExtendedColorType::Rgb8,
          )
          .with_context(|| format!("Couldn't compress {img_path}"))?;
      }
      OutputFormat::Webp => {
        let img = reader
          .decode()
          .with_context(|| format!("Couldn't decode {img_path}"))?;
        let encoded = webp::Encoder::from_image(&img)
          .map_err(|e| anyhow!("Couldn't compress {img_path}: {e}"))?
          .encode(f32::from(quality));
        create_output()?
          .write_all(&encoded)
          .with_context(|| format!("Couldn't write to {}", output_path.display()))?;
      }
    }

    Ok(output_path)
  }

  /// Sent once per image. `error` is set when that image failed.
  #[derive(Debug, Clone, Serialize)]
  struct Progress {
    image: String,
    error: Option<String>,
  }

  /// Compresses every image, continuing past failures. Each image reports its own result
  /// through the `image_compressor_progress` event.
  #[tauri::command]
  pub async fn compress_images(
    images: Vec<String>,
    destination: String,
    quality: u8,
    window: tauri::Window,
  ) -> Result<String, String> {
    let quality = quality.clamp(1, 100);
    run_blocking(move || {
      let start = Instant::now();
      let failed = AtomicUsize::new(0);
      images.par_iter().for_each(|image| {
        let error = compress(image, &destination, quality)
          .err()
          .map(|e| format!("{e:#}"));
        if error.is_some() {
          failed.fetch_add(1, Ordering::Relaxed);
        }
        let progress = Progress {
          image: image.clone(),
          error,
        };
        // Emitting only fails if the window is gone; then nobody is waiting for progress.
        let _ = window.emit("image_compressor_progress", progress);
      });

      let failed = failed.into_inner();
      let elapsed = start.elapsed().as_millis();
      Ok(if failed == 0 {
        format!("All {} images compressed in {elapsed} ms", images.len())
      } else {
        format!(
          "{} of {} images compressed in {elapsed} ms; {failed} failed",
          images.len() - failed,
          images.len()
        )
      })
    })
    .await
  }

  #[cfg(test)]
  #[allow(clippy::unwrap_used)]
  mod tests {
    use super::*;

    /// A fresh, empty directory for one test.
    fn temp_dir(name: &str) -> PathBuf {
      let dir = std::env::temp_dir().join(format!("devtools-x-image-test-{name}"));
      let _ = std::fs::remove_dir_all(&dir);
      std::fs::create_dir_all(&dir).unwrap();
      dir
    }

    fn s(path: &Path) -> &str {
      path.to_str().unwrap()
    }

    #[test]
    fn image_with_alpha_in_other_format_becomes_jpeg() {
      let dir = temp_dir("alpha");
      let input = dir.join("transparent.bmp");
      image::RgbaImage::new(8, 8)
        .save_with_format(&input, image::ImageFormat::Bmp)
        .unwrap();
      let output = compress(s(&input), s(&dir), 50).unwrap();
      assert_eq!(output, dir.join("transparent.compression.jpg"));
      assert!(output.exists());
    }

    #[test]
    fn uppercase_png_is_detected_by_content() {
      let dir = temp_dir("upper");
      let input = dir.join("shot.PNG");
      image::RgbaImage::new(8, 8)
        .save_with_format(&input, image::ImageFormat::Png)
        .unwrap();
      let output = compress(s(&input), s(&dir), 50).unwrap();
      assert_eq!(output, dir.join("shot.compression.png"));
      assert!(output.exists());
    }

    #[test]
    fn non_image_file_is_an_error() {
      let dir = temp_dir("text");
      let input = dir.join("notes");
      std::fs::write(&input, "not an image").unwrap();
      assert!(compress(s(&input), s(&dir), 50).is_err());
    }

    #[test]
    fn missing_file_is_an_error() {
      let dir = temp_dir("missing");
      assert!(compress(s(&dir.join("nope.jpg")), s(&dir), 50).is_err());
    }

    #[test]
    fn missing_destination_is_an_error() {
      let dir = temp_dir("dest");
      let input = dir.join("photo.bmp");
      image::RgbImage::new(8, 8)
        .save_with_format(&input, image::ImageFormat::Bmp)
        .unwrap();
      let err = compress(s(&input), s(&dir.join("no/such/dir")), 50).unwrap_err();
      assert!(format!("{err:#}").contains("Couldn't write to"));
    }
  }
}
