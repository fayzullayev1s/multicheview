"""Every language has every text, with the same variables and tags. Run: python -m unittest test_i18n"""
import json
import os
import re
import unittest

import build

HERE = os.path.dirname(os.path.abspath(__file__))


def phone(code):
    with open(os.path.join(HERE, "i18n", "mobile", code + ".json"), encoding="utf-8") as f:
        return json.load(f)


ORDER = ["uz", "ru", "en", "fr", "de", "zh", "ar", "es"]
PLURALS = {"uz": ["other"], "ru": ["one", "few", "many", "other"], "zh": ["other"], "ar": ["one", "two", "few", "many", "other"]}


def variables(s):
    return {v.split(":")[0] for v in re.findall(r"\{(\w+(?::\w+)?)\}", s)}


def tags(s):
    return sorted(re.findall(r"</?[a-z]+[^>]*>", s))


class Translations(unittest.TestCase):
    def test_order_in_the_pickers(self):
        for mobile in (False, True):
            self.assertEqual(list(build.translations(mobile)), ORDER)

    def test_every_text_is_there(self):
        for mobile in (False, True):
            langs = build.translations(mobile)
            for code, texts in langs.items():
                for key, en in langs["en"].items():
                    if re.search(r"\.(one|other)$", key):
                        continue
                    with self.subTest(lang=code, key=key):
                        self.assertIn(key, texts)
                        self.assertTrue(texts[key].strip())
                        self.assertEqual(variables(texts[key]), variables(en))
                        self.assertEqual(tags(texts[key]), tags(en))

    def test_every_plural_form_is_there(self):
        langs = build.translations()
        bases = [k[:-6] for k in langs["en"] if k.endswith(".other")]
        for code, texts in langs.items():
            for base in bases:
                for form in PLURALS.get(code, ["one", "other"]):
                    with self.subTest(lang=code, key=base, form=form):
                        self.assertIn(f"{base}.{form}", texts)

    def test_phone_texts(self):
        en = phone("en")
        for code in ORDER:
            with self.subTest(lang=code):
                self.assertEqual(set(phone(code)), set(en))


if __name__ == "__main__":
    unittest.main()
