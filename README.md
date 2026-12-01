# Quark

Quark is a lightweight and extensible code editor.

## Features
- Syntax highlighting for 49 supported languages
- Can load custom extensions and themes
- Live server for HTML
- Live Markdown preview
- Git integration
- Built-in terminal
- Language diagnostics for Rust, JavaScript, TypeScript, Python, Go, and C or C++ when those language servers are installed.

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
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Fedora:

```
sudo dnf install webkit2gtk4.1-devel openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel libxdo-devel
sudo dnf group install "C Development Tools and Libraries"
```

Arch:

```
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
```

Then, from this project folder, run:

```
make install
```

That builds Quark and installs it. `make uninstall` removes the installed files.

### Windows

To install Quark on Windows you can use the installer provided.

## Extensions

[EXTENSIONS.md](EXTENSIONS.md) explains how to create and install an extension for Quark.

Test 123
