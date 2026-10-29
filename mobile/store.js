// ================================================================== mobile: data files (Android: MCStore bridge, files under the app's data folder)
// Same layout as the desktop data folder: config.json, reviews/, archives/<user>/... Writes are atomic on the Kotlin side.
const Store = {
  read(rel) { try { return MCStore.read(rel); } catch (e) { return null; } },
  write(rel, text) { return MCStore.write(rel, text); },
  writeBase64(rel, b64) { return MCStore.writeBase64(rel, b64); },
  remove(rel) { return MCStore.remove(rel); },
  list(rel) { try { return JSON.parse(MCStore.list(rel || "")); } catch (e) { return []; } },
  size(rel) { return +MCStore.size(rel || ""); },
  mtime(rel) { return +MCStore.mtime(rel); },                // milliseconds, 0 when missing
  exists(rel) { return this.mtime(rel) > 0; },
  json(rel, dflt) {
    const s = this.read(rel); if (s == null) return dflt;
    try { return JSON.parse(s); } catch (e) { return dflt; }
  },
  writeJson(rel, obj) { if (!this.write(rel, JSON.stringify(obj))) throw new Error("Could not save " + rel); },
};
