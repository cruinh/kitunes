# Development Notes

## General

### Cache clearing

If you hit unexplained Metro or Babel errors in the client, a full cache wipe usually resolves them:

```bash
cd apps/kitunes-client
rm -rf .expo node_modules/.cache && npx expo start --clear
```

### Running tests

```bash
cd apps/media-server
npm test
```

---

## WSL2 on Windows

This project was developed primarily in WSL2 with the browser and Electron app running on the Windows side. A few non-obvious issues came up.

### Hot reload doesn't work

Expo's file watcher relies on `inotify`, which doesn't fire for files on the Windows filesystem (`/mnt/c/…`). Automatic hot reload won't trigger. Instead, press `r` in the Expo terminal to reload manually, or hard-refresh the browser.

### Electron: use the Windows binary

Running `npm install` inside WSL pulls the **Linux** Electron binary. That binary cannot open Windows windows, so `npm start` (which runs `electron .`) silently does nothing.

The workaround is to invoke the Windows binary directly in your start script:

```json
"start": "../kitunes-electron/node_modules/electron/dist/electron.exe ."
```

This path assumes the working directory is `apps/kitunes-electron` and that `npm install` has been run there from WSL (which installs the Linux binary — but the `.exe` is bundled alongside it for exactly this use case).

### Electron: drag-and-drop file paths

In recent Electron on Windows, `file.path` on a dropped `File` object is `undefined`. The fix is to use `webUtils.getPathForFile(file)` exposed through the preload script. This is already handled in the codebase — it's noted here for context if you're tracing that code path.

### Accessing the dev server from Windows

When `expo start --host lan` is running in WSL2, Metro binds to the WSL2 LAN IP (e.g. `http://172.x.x.x:8081`). Open that address in a Windows browser. The standard `localhost` forwarding does not work for LAN-mode Expo.
