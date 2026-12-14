"""Taking over the data of the app's earlier names (legacy.py).   usage: build_app/venv/bin/python test_legacy.py"""
import os
import shutil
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
        for name, slug in (("Multichess", "multichess"), ("MultiP-awn", "multip-awn")):
            for platform, base, old, new in (("darwin", "Library/Application Support", name, "MultiPawn"),
                                             ("win32", "Roaming", name, "MultiPawn"), ("linux", "share", slug, "multipawn")):
                with self.subTest(platform, old=old), mock.patch.object(legacy.sys, "platform", platform):
                    self.put(base, old, "data", "config.json")
                    self.put(base, old, slug + ".log")
                    self.assertEqual(legacy.user_dir(), os.path.join(self.home, base, new))
                    self.assertTrue(self.has(base, new, "data", "config.json") and self.has(base, new, "multipawn.log"))
                    self.assertFalse(self.has(base, old))
                    shutil.rmtree(os.path.join(self.home, base, new))

    def test_both_old_names_the_latest_wins(self):
        with mock.patch.object(legacy.sys, "platform", "win32"):
            self.put("Roaming", "Multichess", "data", "first")
            self.put("Roaming", "MultiP-awn", "data", "second")
            legacy.user_dir()
            self.assertTrue(self.has("Roaming", "MultiPawn", "data", "second") and self.has("Roaming", "Multichess", "data", "first"))

    def test_empty_old_folder_is_passed_over(self):
        with mock.patch.object(legacy.sys, "platform", "linux"):
            os.makedirs(os.path.join(self.home, "share", "multip-awn"))
            self.put("share", "multichess", "data", "a")
            legacy.user_dir()
            self.assertTrue(self.has("share", "multipawn", "data", "a"))

    def test_mac_app_updated_in_place_is_renamed(self):
        with mock.patch.object(legacy.subprocess, "Popen") as start:
            for name, renamed in (("Multichess", True), ("MultiP-awn", True), ("MultiPawn", False)):
                self.assertEqual(legacy.rename_mac_app(os.path.join(self.home, name + ".app")), renamed)
            self.assertTrue(all(c.args[0][-1].endswith("/MultiPawn.app") for c in start.call_args_list))

    def test_first_install_and_existing_new_data(self):
        with mock.patch.object(legacy.sys, "platform", "win32"):
            self.assertTrue(legacy.user_dir().endswith("MultiPawn"))
            self.put("Roaming", "MultiPawn", "data", "new")
            self.put("Roaming", "Multichess", "data", "old")
            legacy.user_dir()
            self.assertTrue(self.has("Roaming", "MultiPawn", "data", "new") and self.has("Roaming", "Multichess", "data", "old"))

    def test_open_old_app_keeps_its_folder_until_next_start(self):
        with mock.patch.object(legacy.sys, "platform", "darwin"):
            self.put("Library/Application Support", "Multichess", "data", "a")
            self.put("Library/WebKit", "app.multichess.desktop", "b")
            self.running = True
            self.assertTrue(legacy.user_dir().endswith("/Multichess"))
            self.assertTrue(self.has("Library/WebKit/app.multichess.desktop/b") and self.has("Library/WebKit/com.multipawn.desktop/b"))
            self.running = False
            self.assertTrue(legacy.user_dir().endswith("/MultiPawn"))

    def test_linux_waits_for_the_old_version_to_quit(self):
        def quits(_):
            self.running = False
        self.running = True
        with mock.patch.object(legacy.sys, "platform", "linux"), mock.patch.object(legacy.time, "sleep", quits):
            self.put("share", "multichess", "data", "a")
            self.assertTrue(legacy.user_dir().endswith("/multipawn") and self.has("share", "multipawn", "data", "a"))

    def test_locked_folder_stays_in_use(self):
        with mock.patch.object(legacy.sys, "platform", "linux"), mock.patch.object(legacy.os, "rename", side_effect=PermissionError):
            self.put("share", "multichess", "data", "a")
            self.assertTrue(legacy.user_dir().endswith("/multichess"))


if __name__ == "__main__":
    unittest.main()
