"""Taking over the data of the app's first name (legacy.py).   usage: build_app/venv/bin/python test_legacy.py"""
import os
import tempfile
import unittest
from unittest import mock

import legacy


class Legacy(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = self.tmp.name
        env = {"HOME": self.home, "APPDATA": os.path.join(self.home, "Roaming"), "XDG_DATA_HOME": os.path.join(self.home, "share")}
        for p in (mock.patch.dict(os.environ, env), mock.patch.object(legacy, "app_running", lambda: self.running)):
            p.start()
            self.addCleanup(p.stop)
        self.running = False

    def put(self, *rel):
        p = os.path.join(self.home, *rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "w").write("x")

    def has(self, *rel):
        return os.path.exists(os.path.join(self.home, *rel))

    def test_moves_everything_on_each_system(self):
        for platform, base, old, new in (("darwin", "Library/Application Support", "Multichess", "MultiP-awn"),
                                         ("win32", "Roaming", "Multichess", "MultiP-awn"), ("linux", "share", "multichess", "multip-awn")):
            with self.subTest(platform), mock.patch.object(legacy.sys, "platform", platform):
                self.put(base, old, "data", "config.json")
                self.put(base, old, "multichess.log")
                self.assertEqual(legacy.user_dir(), os.path.join(self.home, base, new))
                self.assertTrue(self.has(base, new, "data", "config.json") and self.has(base, new, "multip-awn.log"))
                self.assertFalse(self.has(base, old))

    def test_first_install_and_existing_new_data(self):
        with mock.patch.object(legacy.sys, "platform", "win32"):
            self.assertTrue(legacy.user_dir().endswith("MultiP-awn"))
            self.put("Roaming", "MultiP-awn", "data", "new")
            self.put("Roaming", "Multichess", "data", "old")
            legacy.user_dir()
            self.assertTrue(self.has("Roaming", "MultiP-awn", "data", "new") and self.has("Roaming", "Multichess", "data", "old"))

    def test_open_old_app_keeps_its_folder_until_next_start(self):
        with mock.patch.object(legacy.sys, "platform", "darwin"):
            self.put("Library/Application Support", "Multichess", "data", "a")
            self.put("Library/WebKit", "app.multichess.desktop", "b")
            self.running = True
            self.assertTrue(legacy.user_dir().endswith("/Multichess"))
            self.assertTrue(self.has("Library/WebKit/app.multichess.desktop/b") and self.has("Library/WebKit/com.multipawn.desktop/b"))
            self.running = False
            self.assertTrue(legacy.user_dir().endswith("/MultiP-awn"))

    def test_locked_folder_stays_in_use(self):
        with mock.patch.object(legacy.sys, "platform", "linux"), mock.patch.object(legacy.os, "rename", side_effect=PermissionError):
            self.put("share", "multichess", "data", "a")
            self.assertTrue(legacy.user_dir().endswith("/multichess"))


if __name__ == "__main__":
    unittest.main()
