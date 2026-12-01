# Extensions

An extension is a folder that adds something to Quark. A command, a snippet, a file type, or a set of colors. You only need the parts you want. A folder with one small JSON file is enough to start, and you can add the rest later.

## Make a folder

Create a folder named `hello.quark`. Inside it, add a file called `extension.json`:

```json
{
  "id": "hello.quark",
  "name": "Hello Quark",
  "description": "A small example."
}
```

The folder name and `id` have to be the same. `name` is the label you see in Quark. `description` is optional. An id can use letters, numbers, dots, dashes, and underscores, as in `hello.quark`.

In Quark, open Extensions and choose **Add Extension**, then pick that folder. Quark copies it in. Adding the same id again replaces the older copy.

You can also copy the folder in yourself:

- Windows: `%APPDATA%\com.quark.app\extensions\hello.quark`
- Linux: `~/.config/com.quark.app/extensions/hello.quark`
- macOS: `~/Library/Application Support/com.quark.app/extensions/hello.quark`

If you edit the files after that, click **Reload** in the Extensions view. Quark does not watch the folder for you. The same view can disable an extension, remove it, or open its folder. If something is wrong, the extension is marked Error and the message is shown there.

This extension only appears in the list. The sections below are how you make it do something.

## A command

A command is an action you run from the command palette.

Point `extension.json` at a script, and list the command:

```json
{
  "id": "hello.quark",
  "name": "Hello Quark",
  "description": "Inserts a greeting.",
  "main": "main.js",
  "contributes": {
    "commands": [
      { "id": "hello.quark.insert", "title": "Hello Quark: Insert Greeting" }
    ]
  }
}
```

`main` is a file in the same folder. Write it as `main.js`. A full path, a backslash, or `..` is rejected, because the script has to stay inside the extension.

The `commands` list is the name shown in the Extensions view. The command does not run until `main.js` registers that same id. Create `main.js` next to `extension.json`:

```js
quark.registerCommand({
  id: "hello.quark.insert",
  title: "Hello Quark: Insert Greeting",
  run(ctx) {
    const greeting = "// Hello from Quark\n";
    const current = ctx.getContent();
    if (typeof current !== "string" || current.startsWith(greeting)) return;
    ctx.setContent(greeting + current);
  },
});
```

Quark runs this file and passes it one value, `quark`. `ctx` is the file you have open:

- `path` is the full path, or `null` when no file is open
- `languageId` is that file's language, or `null`
- `getContent()` returns the text
- `setContent(text)` replaces the whole text in the editor

Reload the extension, then run **Hello Quark: Insert Greeting** from the command palette.

## A shortcut

Add a `keybindings` list beside `commands`:

```json
"keybindings": [
  { "key": "Ctrl+Alt+H", "command": "hello.quark.insert" }
]
```

Write `Ctrl`, `Shift`, and `Alt` in that order, then the key, with `+` between them. `Ctrl+Alt+H` is good. `Alt+Ctrl+H` is not, because the modifiers are in the wrong order. `Cmd` and `Mod` are read as `Ctrl`.

## A snippet

A snippet is a piece of text Quark offers while you type. Add it under `contributes`:

```json
"snippets": [
  {
    "language": "javascript",
    "label": "hello",
    "template": "console.log(\"Hello from Quark\");"
  }
]
```

`language` is the language of the file you are typing in. A normal `.js` file is `javascript`. Open one, type `hello`, and Quark offers the snippet.

## A file type Quark already knows how to color

If you have your own filename ending and you want an existing highlighter, add a `languages` entry:

```json
"languages": [
  { "id": "note", "name": "Note", "extensions": ["note"], "language": "markdown" }
]
```

`extensions` is the ending without the dot, so this matches `ideas.note`. Quark colors it like Markdown. For a snippet in that file, `language` is still `note`, because that is the id you gave the file type.

`language` has to be a name from the list at the bottom. A name that is not in the list is skipped, and the rest of the extension still loads.

## Your own highlighter

For a language Quark does not already have, register it from `main.js`:

```js
quark.registerLanguage({
  id: "tiny",
  name: "Tiny",
  extensions: ["tiny"],
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match(/^(let|fn)\b/)) return "keyword";
    if (stream.match(/^"([^"\\]|\\.)*"/)) return "string";
    if (stream.match(/^\d+/)) return "number";
    if (stream.match(/^[A-Za-z_][\w]*/)) return "variableName";
    stream.next();
    return null;
  },
});
```

This colors files ending in `.tiny`. `filenames` can match a whole name instead, such as `"Dockerfile"`.

`token` walks along the line. Every time it is called, it has to move forward. `eatSpace`, `match`, `skipToEnd`, and `next` all do that. The `stream.next()` at the end is what handles a character none of the earlier rules wanted. If you return without moving, Quark gets stuck on that character.

Return `keyword`, `string`, `comment`, `number`, `variableName`, or another token name. Return `null` for text you want left alone.

You can reuse a built-in highlighter from here too, with `language: "markdown"` instead of `token`. If that name is misspelled, this extension fails to load. That is stricter than the `languages` list in `extension.json`, which skips a bad name. If you set both `token` and `language`, Quark uses `token`.

## When a file opens

`onOpenFile` runs after a text file is opened. This fills an empty `.note` file:

```js
quark.onOpenFile(function (ctx) {
  if (!ctx.path || !ctx.path.endsWith(".note")) return;
  if (ctx.getContent().length > 0) return;
  ctx.setContent("# Note\n");
});
```

`ctx` is the same object a command gets.

## Format a file

```js
quark.registerFormatter({
  languageId: "javascript",
  format(source) {
    return source.trim() + "\n";
  },
});
```

`format` receives the text and returns the replacement. It may return a promise. Quark uses it when you format that language. Formatting when you save is off until you turn it on in Settings.

## Colors

A theme is a JSON file of colors. Add `"theme": "theme.json"` to `extension.json`, then copy the file below and change the colors. Keep every field name. If one is missing, the theme does not load. Colors are normal CSS colors, such as `#d4a0ff`. `dark` is `true` or `false`.

```json
{
  "id": "hello.quark.dusk",
  "name": "Hello Dusk",
  "dark": true,
  "background": "#2a2438",
  "foreground": "#e6dff5",
  "muted": "#9a8fb3",
  "panel": "#221d2e",
  "border": "#3a314c",
  "accent": "#d4a0ff",
  "hover": "#332b45",
  "text": "#ffffff",
  "error": "#ff8b9a",
  "dirty": "#f0c674",
  "scrollbarTrack": "#221d2e",
  "scrollbarThumb": "#5a4d73",
  "editorBackground": "#2a2438",
  "editorForeground": "#e6dff5",
  "selection": "#4a3d66",
  "gutter": "#221d2e",
  "terminal": {
    "background": "#2a2438",
    "foreground": "#e6dff5",
    "cursor": "#d4a0ff",
    "selection": "#4a3d66"
  }
}
```

The theme `id` follows the same rules as an extension id. You can skip the file and call `quark.registerTheme` from `main.js` with this same object.

## Highlighter names

Use one of these when you want a highlighter Quark already has:

`javascript`, `jsx`, `typescript`, `tsx`, `json`, `html`, `css`, `markdown`, `rust`, `python`, `c`, `cpp`, `csharp`, `java`, `kotlin`, `scala`, `dart`, `objectivec`, `objectivecpp`, `go`, `ruby`, `php`, `shell`, `powershell`, `sql`, `xml`, `yaml`, `toml`, `lua`, `swift`, `haskell`, `clojure`, `elm`, `erlang`, `julia`, `perl`, `r`, `cmake`, `docker`, `ini`, `diff`, `protobuf`, `vb`, `fortran`, `groovy`, `pascal`, `nginx`, `sass`, `stylus`
