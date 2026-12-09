import {
  ActionIcon,
  Autocomplete,
  Badge,
  Box,
  Button,
  Group,
  Pagination,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconCopy, IconEdit, IconTrash } from "@tabler/icons-react";
import * as clipboard from "@tauri-apps/plugin-clipboard-manager";
import { confirm } from "@tauri-apps/plugin-dialog";
import Database from "@tauri-apps/plugin-sql";
import { useEffect, useState } from "react";

import { Monaco } from "@/Components/MonacoWrapper";
import { showError } from "@/utils/functions";

interface Snippet {
  id: number;
  title: string;
  code: string;
  language: string;
  tags: string | null;
  note: string | null;
  created_at: string;
}

const PAGE_SIZE = 10;
const SEARCH_LIMIT = 50;

/** Monaco language ids, suggested in the Language field. Any other text is still accepted. */
const LANGUAGES = [
  "plaintext",
  "javascript",
  "typescript",
  "json",
  "html",
  "css",
  "scss",
  "markdown",
  "python",
  "rust",
  "go",
  "java",
  "kotlin",
  "swift",
  "c",
  "cpp",
  "csharp",
  "php",
  "ruby",
  "shell",
  "powershell",
  "sql",
  "yaml",
  "xml",
  "dockerfile",
  "graphql",
  "lua",
  "perl",
  "r",
  "dart",
  "scala",
  "elixir",
  "ini",
];

/**
 * Builds an FTS5 query from what the user typed: every word becomes a quoted prefix match
 * (`"word"*`), so quotes, `-` and `:` can't break the query syntax. Words are ANDed and matched
 * against every indexed column (title, code, note, tags).
 */
function ftsQuery(term: string): string {
  return term
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .map((word) => `"${word.replace(/"/g, '""')}"*`)
    .join(" ");
}

const tagList = (tags: string | null) =>
  (tags ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

const Snippets = () => {
  const [db, setDb] = useState<Database | null>(null);
  const [activeTab, setActiveTab] = useState<string>("search");

  // Create / edit form. editingId is set while an existing snippet is being edited.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState("");
  const [tags, setTags] = useState("");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");

  // List and preview.
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch] = useDebouncedValue(searchTerm, 250);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  // Bumped after a save or delete so the list reloads.
  const [listVersion, setListVersion] = useState(0);

  const query = ftsQuery(debouncedSearch);
  const searching = query.length > 0;
  const selected = snippets.find((s) => s.id === selectedId) ?? null;

  // The SQL plugin keeps one shared pool per database file, so the connection is not closed on
  // unmount: a late close() (for example from StrictMode's double mount in dev) would close the
  // pool the current mount is using.
  useEffect(() => {
    let cancelled = false;
    Database.load("sqlite:devtools.db")
      .then((database) => {
        if (!cancelled) setDb(database);
      })
      .catch((e) => showError("Couldn't open the snippets database", e));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!db) return;
    let cancelled = false;

    const load = async () => {
      try {
        if (searching) {
          const rows = await db.select<Snippet[]>(
            `SELECT snippets.* FROM snippets
             JOIN snippets_fts ON snippets.id = snippets_fts.rowid
             WHERE snippets_fts MATCH $1
             ORDER BY rank
             LIMIT ${SEARCH_LIMIT}`,
            [query]
          );
          if (!cancelled) setSnippets(rows);
          return;
        }
        const [{ count }] = await db.select<{ count: number }[]>(
          "SELECT COUNT(*) AS count FROM snippets"
        );
        const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
        const current = Math.min(page, pages);
        const rows = await db.select<Snippet[]>(
          "SELECT * FROM snippets ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2",
          [PAGE_SIZE, (current - 1) * PAGE_SIZE]
        );
        if (cancelled) return;
        setTotalPages(pages);
        if (current !== page) setPage(current);
        setSnippets(rows);
      } catch (e) {
        if (!cancelled) showError("Couldn't load snippets", e);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [db, query, page, listVersion]);

  // A new search starts on the first page.
  useEffect(() => setPage(1), [query]);

  const clearForm = () => {
    setEditingId(null);
    setTitle("");
    setLanguage("");
    setTags("");
    setNote("");
    setCode("");
  };

  const handleSave = async () => {
    if (!db) return;
    const missing = [
      !title.trim() && "title",
      !language.trim() && "language",
      !code.trim() && "code",
    ].filter(Boolean);
    if (missing.length > 0) {
      showError(
        "Can't save the snippet",
        `Please add a ${missing.join(", ")}.`
      );
      return;
    }

    try {
      let savedId = editingId;
      if (editingId !== null) {
        await db.execute(
          "UPDATE snippets SET title = $1, code = $2, language = $3, tags = $4, note = $5 WHERE id = $6",
          [title, code, language, tags, note, editingId]
        );
      } else {
        const result = await db.execute(
          "INSERT INTO snippets (title, code, language, tags, note) VALUES ($1, $2, $3, $4, $5)",
          [title, code, language, tags, note]
        );
        savedId = result.lastInsertId ?? null;
      }

      notifications.show({
        title: editingId !== null ? "Snippet updated" : "Snippet saved",
        message: title,
        color: "green",
      });
      clearForm();
      setSelectedId(savedId);
      setListVersion((v) => v + 1);
      setActiveTab("search");
    } catch (e) {
      showError("Couldn't save the snippet", e);
    }
  };

  const handleDelete = async (snippet: Snippet) => {
    if (!db) return;
    const yes = await confirm(`Delete "${snippet.title}"?`, {
      title: "Delete snippet",
      kind: "warning",
      okLabel: "Delete",
      cancelLabel: "Cancel",
    });
    if (!yes) return;
    try {
      await db.execute("DELETE FROM snippets WHERE id = $1", [snippet.id]);
      if (selectedId === snippet.id) setSelectedId(null);
      if (editingId === snippet.id) clearForm();
      setListVersion((v) => v + 1);
    } catch (e) {
      showError("Couldn't delete the snippet", e);
    }
  };

  const handleEdit = (snippet: Snippet) => {
    setEditingId(snippet.id);
    setTitle(snippet.title);
    setLanguage(snippet.language);
    setTags(snippet.tags ?? "");
    setNote(snippet.note ?? "");
    setCode(snippet.code);
    setActiveTab("create");
  };

  const handleCopy = async (snippet: Snippet) => {
    try {
      await clipboard.writeText(snippet.code);
      setCopiedId(snippet.id);
      setTimeout(
        () => setCopiedId((id) => (id === snippet.id ? null : id)),
        1500
      );
    } catch (e) {
      showError("Couldn't copy the snippet", e);
    }
  };

  const copyIcon = (snippet: Snippet) =>
    copiedId === snippet.id ? <IconCheck size={16} /> : <IconCopy size={16} />;

  return (
    <Stack h="100%" style={{ overflow: "auto" }}>
      <Tabs value={activeTab} onChange={(v) => setActiveTab(v ?? "search")}>
        <Tabs.List>
          <Tabs.Tab value="search">Snippets</Tabs.Tab>
          <Tabs.Tab value="create">
            {editingId !== null ? "Edit snippet" : "Create snippet"}
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="search" pt="md">
          <Group align="start" wrap="nowrap" gap="lg">
            {/* List */}
            <Stack w="40%" miw={280} gap="sm">
              <TextInput
                placeholder="Search title, code, note and tags"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.currentTarget.value)}
              />
              {snippets.length === 0 ? (
                <Text c="dimmed" size="sm">
                  {searching
                    ? "No snippets match your search."
                    : "No snippets yet. Add one in the Create snippet tab."}
                </Text>
              ) : (
                <Table highlightOnHover verticalSpacing="xs">
                  <Table.Tbody>
                    {snippets.map((snippet) => (
                      <Table.Tr
                        key={snippet.id}
                        onClick={() => setSelectedId(snippet.id)}
                        style={{ cursor: "pointer" }}
                        bg={
                          snippet.id === selectedId
                            ? "var(--mantine-primary-color-light)"
                            : undefined
                        }
                      >
                        <Table.Td>
                          <Text size="sm" fw={500} lineClamp={1}>
                            {snippet.title}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {snippet.language}
                          </Text>
                        </Table.Td>
                        <Table.Td w={40}>
                          <Tooltip
                            label={
                              copiedId === snippet.id ? "Copied" : "Copy code"
                            }
                          >
                            <ActionIcon
                              variant="subtle"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopy(snippet);
                              }}
                            >
                              {copyIcon(snippet)}
                            </ActionIcon>
                          </Tooltip>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}
              {searching ? (
                snippets.length === SEARCH_LIMIT && (
                  <Text size="xs" c="dimmed">
                    Showing the best {SEARCH_LIMIT} matches.
                  </Text>
                )
              ) : (
                <Pagination
                  size="sm"
                  value={page}
                  onChange={setPage}
                  total={totalPages}
                />
              )}
            </Stack>

            {/* Preview */}
            <Stack style={{ flex: 1, minWidth: 0 }} gap="sm">
              {selected ? (
                <>
                  <Group justify="space-between" wrap="nowrap" align="start">
                    <Stack gap={4} style={{ minWidth: 0 }}>
                      <Title order={4} style={{ wordBreak: "break-word" }}>
                        {selected.title}
                      </Title>
                      <Group gap={6}>
                        <Badge variant="light">{selected.language}</Badge>
                        {tagList(selected.tags).map((tag) => (
                          <Badge key={tag} variant="outline" color="gray">
                            {tag}
                          </Badge>
                        ))}
                        <Text size="xs" c="dimmed">
                          {new Date(selected.created_at).toLocaleDateString()}
                        </Text>
                      </Group>
                    </Stack>
                    <Group gap="xs" wrap="nowrap">
                      <Button
                        size="xs"
                        leftSection={copyIcon(selected)}
                        onClick={() => handleCopy(selected)}
                      >
                        {copiedId === selected.id ? "Copied" : "Copy"}
                      </Button>
                      <Tooltip label="Edit">
                        <ActionIcon
                          variant="default"
                          onClick={() => handleEdit(selected)}
                        >
                          <IconEdit size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label="Delete">
                        <ActionIcon
                          variant="default"
                          color="red"
                          onClick={() => handleDelete(selected)}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </Group>
                  {selected.note && (
                    <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                      {selected.note}
                    </Text>
                  )}
                  <Box h="60vh">
                    <Monaco
                      language={selected.language.toLowerCase()}
                      value={selected.code}
                      extraOptions={{ readOnly: true, domReadOnly: true }}
                    />
                  </Box>
                </>
              ) : (
                snippets.length > 0 && (
                  <Text c="dimmed" size="sm">
                    Select a snippet to see its code.
                  </Text>
                )
              )}
            </Stack>
          </Group>
        </Tabs.Panel>

        <Tabs.Panel value="create" pt="md">
          <Stack>
            <TextInput
              label="Title"
              required
              value={title}
              onChange={(e) => setTitle(e.currentTarget.value)}
            />
            <Autocomplete
              label="Language"
              required
              placeholder="javascript, rust, sql…"
              data={LANGUAGES}
              value={language}
              onChange={setLanguage}
            />
            <TextInput
              label="Tags (comma-separated)"
              value={tags}
              onChange={(e) => setTags(e.currentTarget.value)}
            />
            <Textarea
              label="Note"
              value={note}
              onChange={(e) => setNote(e.currentTarget.value)}
              minRows={2}
              autosize
            />
            <Box h="300px">
              <Monaco
                language={language.toLowerCase()}
                value={code}
                setValue={(value) => setCode(value ?? "")}
              />
            </Box>
            <Group>
              <Button variant="light" onClick={clearForm}>
                {editingId !== null ? "Cancel edit" : "Clear"}
              </Button>
              <Button onClick={handleSave}>
                {editingId !== null ? "Save changes" : "Save snippet"}
              </Button>
            </Group>
          </Stack>
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
};

export default Snippets;
