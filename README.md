# Quark

Quark is a lightweight and extensible code editor.

![Quark](docs/quark-preview.png)

## Features
- Syntax highlighting for 49 supported languages
- Can install extensions and themes
- Live server for HTML
- Live Markdown preview
- Git integration
- Built-in terminal
- Language diagnostics for Rust, JavaScript, TypeScript, Python, Go, and C or C++ (Needs language servers).
- Debugging for Python, Go, JavaScript, TypeScript, and PHP (Needs external tools)

## Installation

### Linux

#### Provided packages

  To install Quark on Linux you can use the provided `.deb`, `.rpm` and AppImage packages. Alternatively, you can manually build and install Quark as shown below.

#### Manual Installation

Before building, install:

- Node.js 22 or newer, including npm, from [nodejs.org](https://nodejs.org). The Debian and Ubuntu `nodejs` package is too old.
- Rust, from [rustup.rs](https://rustup.rs).
- WebKitGTK 4.1, a C compiler, and the libraries below. Quark's window uses the system WebKit.

Debian and Ubuntu:

```
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libayatana-appindicator3-dev librsvg2-dev
```

Fedora:

```
sudo dnf install webkit2gtk4.1-devel curl wget file libappindicator-gtk3-devel librsvg2-devel libxdo-devel
sudo dnf group install "C Development Tools and Libraries"
```

Arch:

```
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
```

Then, from this project folder, run:

```
make install
```

That builds Quark and installs it. `make uninstall` removes the installed files.

### Windows

To install Quark on Windows you can use the installer provided.

## External programs

Quark does not come with language tools. For features like language servers or debugging you will need to download the tools yourself.

### Git

The Changes panel reads and writes to a repository with `git`.

- Windows: install [Git for Windows](https://git-scm.com/download/win).
- Linux: install the `git` package from your distribution.

### Language servers

Diagnostics, completion, hover, and go to definition use the language server for the open file.

| Language | Program | Install |
| --- | --- | --- |
| Rust | `rust-analyzer` | `rustup component add rust-analyzer` |
| JavaScript and TypeScript | `typescript-language-server` | `npm install -g typescript-language-server typescript` |
| Python | `pyright-langserver` | `npm install -g pyright` |
| Go | `gopls` | `go install golang.org/x/tools/gopls@latest` |
| C and C++ | `clangd` | Install LLVM and put `clangd` on your PATH. |

### Debugging

| Language | What you need | Install |
| --- | --- | --- |
| JavaScript and TypeScript | Node.js, which includes its inspector | [nodejs.org](https://nodejs.org) |
| Python | Python, and the `debugpy` package | `python -m pip install debugpy` |
| Go | Go, and Delve (`dlv`) | `go install github.com/go-delve/delve/cmd/dlv@latest` |
| PHP | PHP, and the Xdebug extension | Install PHP, then install Xdebug for that exact PHP build. Windows builds are listed on [xdebug.org/download](https://xdebug.org/download). Copy `php_xdebug.dll` into PHP's `ext` folder and add `zend_extension=php_xdebug.dll` to `php.ini`. Linux often has a `php-xdebug` package. |

`dlv` is also found in `%USERPROFILE%\go\bin` on Windows and `~/go/bin` on macOS and Linux when that directory is not on PATH. Xdebug has to be loaded by the `php` program Quark starts. Quark turns `xdebug.mode` on for that one process and listens only on `127.0.0.1`.

## Extensions

Extensions can be installed from the Extensions tab in the sidebar.

To learn how to create extensions, visit the [docs](https://quarkcode.xyz/docs).
