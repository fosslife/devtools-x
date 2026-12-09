import { notifications } from "@mantine/notifications";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile, readTextFile, writeFile } from "@tauri-apps/plugin-fs";

interface DialogFilter {
  /** Filter name. */
  name: string;
  /**
   * Extensions to filter, without a `.` prefix.
   * @example
   * ```typescript
   * extensions: ['svg', 'png']
   * ```
   */
  extensions: string[];
}

/**
 * Turns anything thrown or rejected into a readable message. Tauri commands that return
 * `Result<T, String>` reject with the plain string.
 */
export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Shows a red notification for a failed action, such as a rejected Tauri command. */
export function showError(title: string, error: unknown) {
  console.error(title, error);
  notifications.show({ title, message: errorMessage(error), color: "red" });
}

type FileType = "text" | "binary";

type ResponseType<T extends FileType> = T extends "text" ? string : Uint8Array;

export async function openFileAndGetData<T extends FileType>(
  title: string,
  dialogFilter: DialogFilter[],
  fileType: T
): Promise<ResponseType<T>> {
  const file = await open({
    title: title,
    directory: false,
    multiple: false,
    filters: dialogFilter,
  });

  if (!file) {
    throw notifications.show({
      title: "Error!",
      message: "No file selected",
      color: "red",
    });
  } else {
    const data =
      fileType === "text"
        ? ((await readTextFile(file as string)) as unknown as Promise<
            ResponseType<T>
          >)
        : ((await readFile(file as string)) as unknown as Promise<
            ResponseType<T>
          >);
    return data;
  }
}

export async function saveDataToFile(
  contents: string,
  title: string,
  filters: DialogFilter[],
  notification?: { message: string; title: string }
) {
  const path = await save({
    title,
    filters,
  });

  if (!path) {
    throw notifications.show({
      title: "Error!",
      message: "No path selected",
      color: "red",
    });
  }

  const data = new TextEncoder().encode(contents);

  await writeFile(path, data).then(() => {
    notifications.show({
      title: notification?.title || "Success!",
      message: notification?.message || "File saved successfully",
      color: "green",
    });
  });
}
