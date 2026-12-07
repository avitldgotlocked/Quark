PREFIX ?= /usr/local
APP_ID := com.quark.app

.PHONY: all build install uninstall

all: build

build:
	npm ci
	@set -eu; \
	set --; \
	if command -v dpkg-deb >/dev/null 2>&1; then set -- "$$@" deb; fi; \
	if command -v rpmbuild >/dev/null 2>&1; then set -- "$$@" rpm; fi; \
	if [ "$$#" -gt 0 ]; then \
		npm run tauri build -- --bundles "$$@"; \
	else \
		npm run tauri build -- --no-bundle; \
	fi

install: build
	@set -eu; \
	if [ -n "$(DESTDIR)" ] || [ "$$(id -u)" -eq 0 ]; then run() { "$$@"; }; else run() { sudo "$$@"; }; fi; \
	desktop=$$(mktemp); \
	sed "s|@PREFIX@|$(PREFIX)|g" src-tauri/quark.desktop > "$$desktop"; \
	run install -Dm755 src-tauri/target/release/quark "$(DESTDIR)$(PREFIX)/bin/quark"; \
	run install -Dm644 "$$desktop" "$(DESTDIR)$(PREFIX)/share/applications/$(APP_ID).desktop"; \
	run install -Dm644 src-tauri/icons/32x32.png "$(DESTDIR)$(PREFIX)/share/icons/hicolor/32x32/apps/quark.png"; \
	run install -Dm644 src-tauri/icons/128x128.png "$(DESTDIR)$(PREFIX)/share/icons/hicolor/128x128/apps/quark.png"; \
	run install -Dm644 src-tauri/icons/128x128@2x.png "$(DESTDIR)$(PREFIX)/share/icons/hicolor/256x256/apps/quark.png"; \
	run install -Dm644 src-tauri/icons/icon.png "$(DESTDIR)$(PREFIX)/share/icons/hicolor/512x512/apps/quark.png"; \
	run install -Dm644 src-tauri/icons/128x128.png "$(DESTDIR)$(PREFIX)/share/pixmaps/quark.png"; \
	theme="$(DESTDIR)$(PREFIX)/share/icons/hicolor/index.theme"; \
	if [ -f "$$theme" ] && cmp -s src-tauri/icons/hicolor.index.theme "$$theme"; then \
		run rm -f "$$theme" "$(DESTDIR)$(PREFIX)/share/icons/hicolor/icon-theme.cache"; \
	fi; \
	rm -f "$$desktop"; \
	if [ -z "$(DESTDIR)" ] && command -v update-desktop-database >/dev/null 2>&1; then \
		run update-desktop-database "$(PREFIX)/share/applications" || true; \
	fi

uninstall:
	@set -eu; \
	if [ -n "$(DESTDIR)" ] || [ "$$(id -u)" -eq 0 ]; then run() { "$$@"; }; else run() { sudo "$$@"; }; fi; \
	run rm -f "$(DESTDIR)$(PREFIX)/bin/quark"; \
	run rm -f "$(DESTDIR)$(PREFIX)/share/applications/$(APP_ID).desktop"; \
	run rm -f "$(DESTDIR)$(PREFIX)/share/icons/hicolor/32x32/apps/quark.png"; \
	run rm -f "$(DESTDIR)$(PREFIX)/share/icons/hicolor/128x128/apps/quark.png"; \
	run rm -f "$(DESTDIR)$(PREFIX)/share/icons/hicolor/256x256/apps/quark.png"; \
	run rm -f "$(DESTDIR)$(PREFIX)/share/icons/hicolor/512x512/apps/quark.png"; \
	run rm -f "$(DESTDIR)$(PREFIX)/share/pixmaps/quark.png"; \
	theme="$(DESTDIR)$(PREFIX)/share/icons/hicolor/index.theme"; \
	if [ -f "$$theme" ] && cmp -s src-tauri/icons/hicolor.index.theme "$$theme"; then \
		run rm -f "$$theme" "$(DESTDIR)$(PREFIX)/share/icons/hicolor/icon-theme.cache"; \
	fi
