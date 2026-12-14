"""Builds the "make your own piece set" guide as PDF (en / uz / ru) with headless Chrome. Run: python3 docs/piece-guide/build_guide.py"""
import base64
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "docs")
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

ICON = base64.b64encode(open(os.path.join(ROOT, "assets", "icon.png"), "rb").read()).decode()

# Simple pieces drawn for this guide (45 x 45, own artwork). Colours come from CSS variables so one drawing serves both sides.
PIECES = {
    "P": '<circle cx="22.5" cy="12.5" r="5"/><path d="M15 36c0-8.5 3.5-10.5 7.5-14 4 3.5 7.5 5.5 7.5 14z"/><rect x="11" y="35.5" width="23" height="4.5" rx="1.8"/>',
    "R": '<path d="M15 32V17h15v15z"/><path d="M12 17V9h4v3h4V9h5v3h4V9h4v8z"/><path d="M12.5 32h20v4h-20z"/><rect x="10" y="35.5" width="25" height="4.5" rx="1.8"/>',
    "B": '<circle cx="22.5" cy="8.5" r="3.2"/><path d="M22.5 12c7 5 10 11 6.5 19h-13c-3.5-8-.5-14 6.5-19z"/><path d="M14 31h17v4.5H14z"/><rect x="11" y="35.5" width="23" height="4.5" rx="1.8"/><path d="M19.5 20.5l6 5" fill="none"/>',
    "N": '<path d="M12 36c0-10 4-13 8-18-2 .5-4 1.5-6 3l-2.5-4.5L21 6c9-1 17 5 17 18v12z"/><circle cx="23.5" cy="14" r="1.3" style="fill:var(--e);stroke:none"/><rect x="10" y="35.5" width="27" height="4.5" rx="1.8"/>',
    "Q": '<circle cx="9" cy="12" r="2.6"/><circle cx="16" cy="8.5" r="2.6"/><circle cx="22.5" cy="7" r="2.6"/><circle cx="29" cy="8.5" r="2.6"/><circle cx="36" cy="12" r="2.6"/><path d="M8 14l5 16h19l5-16-7 8-4-10-4 10-4-10z"/><path d="M12 30h21v5H12z"/><rect x="10" y="35" width="25" height="5" rx="1.8"/>',
    "K": '<path d="M22.5 3.5v8M18.5 7.5h8" fill="none" stroke-width="2.3"/><path d="M22.5 14c-6-3-13 0-12 7 1 6 6 9 7 14h10c1-5 6-8 7-14 1-7-6-10-12-7z"/><rect x="11" y="34.5" width="23" height="5.5" rx="1.8"/>',
}
SYMBOLS = "".join('<symbol id="%s" viewBox="0 0 45 45"><g stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7">%s</g></symbol>' % (k, v) for k, v in PIECES.items())


def pc(color, p, size=None, cls=""):
    st = ' style="width:%s;height:%s"' % (size, size) if size else ""
    return '<svg class="pc %s %s" viewBox="0 0 45 45"%s><use href="#%s"/></svg>' % ("w" if color == "w" else "b", cls, st, p)


def board_strip():
    cells = ""
    order = "RNBQKBNR"
    for r, row in enumerate(["b", "b", "w", "w"]):
        for c in range(8):
            dark = (r + c) % 2 == 1
            piece = order[c] if r in (0, 3) else "P"
            cells += '<div class="sq %s">%s</div>' % ("d" if dark else "l", pc(row, piece))
    return '<div class="strip">%s</div>' % cells


NAMES = [("w", p) for p in "KQRBNP"] + [("b", p) for p in "KQRBNP"]
FULL = {
    "en": dict(K="king", Q="queen", R="rook", B="bishop", N="knight", P="pawn", w="white", b="black"),
    "uz": dict(K="shoh", Q="farzin", R="ruh", B="fil", N="ot", P="piyoda", w="oq", b="qora"),
    "ru": dict(K="король", Q="ферзь", R="ладья", B="слон", N="конь", P="пешка", w="белый", b="чёрный"),
}

T = {
    "en": dict(
        lang="en", ver="Guide for MultiP-awn 0.1.5",
        title="Make your own<br>piece set", sub="A short step-by-step guide. No coding, no extra tools: twelve pictures and a minute in Settings.",
        glance="The whole thing in 30 seconds",
        cards=[("12", "images", "Six white and six black pieces: king, queen, rook, bishop, knight, pawn."),
               ("wK", "exact file names", "w or b for the colour, then K Q R B N P for the piece: wK.svg … bP.svg."),
               ("SVG", "or PNG", "All twelve in the same format. SVG stays sharp at any size; PNG needs at least 256 px."),
               ("1:1", "square, see-through", "Each picture is a square with a transparent background; the piece almost fills it.")],
        steps_h="Step by step",
        steps=[("Prepare the twelve pieces", "Draw them in any vector or image editor (Inkscape, Figma, Illustrator, Affinity, Photopea …), or start from artwork you are allowed to use. Export every piece as its own square image with a transparent background."),
               ("Name the files exactly", "First letter <b>w</b> (white) or <b>b</b> (black), second letter the piece: <b>K Q R B N P</b>. So <b>wK.svg</b> is the white king and <b>bN.svg</b> is the black knight."),
               ("Keep them together", "Put all twelve in one folder: all <b>.svg</b> or all <b>.png</b>. A mix of the two is not accepted."),
               ("Add the set in MultiP-awn", "Open <b>Settings → Board &amp; Pieces → Piece set</b>, press <b>Add your own</b> and select all twelve files at once (<b>⌘A</b> on Mac, <b>Ctrl+A</b> on Windows and Linux)."),
               ("Name it and save", "Type a name (letters, numbers and dashes, up to 24 characters) and press <b>Save</b>. The board switches to your set right away. To delete it later, select it in Settings and press <b>Remove</b>.")],
        mock_row="Piece set", mock_add="Add your own", mock_you="your set",
        names_h="The twelve file names",
        names_p="Colour first, piece second. Capital letters are the convention; the app also accepts lowercase.",
        fmt_h="Which format?",
        svg_h="SVG — recommended", svg=["Sharp at every board size.", "Must have a <code>viewBox</code>, for example <code>viewBox=\"0 0 45 45\"</code>, and be square.", "Keep everything inside the file: no linked pictures, web fonts or scripts (they are blocked for safety). Turn text into outlines.", "Up to 1.5 MB per file."],
        png_h="PNG — also fine", png=["A real PNG with a transparent background, not a renamed JPG.", "Square, at least 256 × 256 px; 512 × 512 is ideal for large boards.", "Up to 1.5 MB per file."],
        no="Not supported: JPG, WebP, GIF (no transparency, or not accepted).",
        tips_h="Make it look great",
        tips=["Give all twelve the same size, the same margin (about 3–5 %) and the same baseline, so the pieces line up.", "Keep white pieces light with a dark outline and black pieces dark with a light edge; they must read well on both light and dark squares.", "Try the set on a light and a dark board colour (Settings → Board &amp; Pieces) before you share it."],
        trouble_h="If something goes wrong",
        trouble=[("“Check the file names…”", "A file is missing or misnamed; the message lists which ones. You need exactly the twelve names on page 4."),
                 ("“Use twelve .svg … not a mix”", "Some files are SVG and some PNG. Export all twelve in one format."),
                 ("“… is too big”", "A file is over 1.5 MB. Simplify the drawing or export the PNG smaller."),
                 ("“… is not a PNG image”", "The file was only renamed. Open it in your editor and export a real PNG."),
                 ("“That name is taken”", "Built-in sets cannot be replaced. Pick another name; re-using the name of your own set replaces it."),
                 ("Blurry or tiny pieces", "PNG too small, or the picture is not square or has a big empty margin. Use SVG, or a 512 px square with a small margin.")],
        share_h="Sharing your set",
        share="Zip the twelve files and send them to a friend. They follow steps 4 and 5 and get exactly your set.",
        rights="Only use artwork you made yourself or have the right to use. MultiP-awn is free and non-commercial.",
        page="Page",
    ),
    "uz": dict(
        lang="uz", ver="MultiP-awn 0.1.5 uchun qo‘llanma",
        title="O‘zingizning<br>dona to‘plamingiz", sub="Qisqa, bosqichma-bosqich qo‘llanma. Dasturlash ham, qo‘shimcha dastur ham kerak emas: o‘n ikkita rasm va Sozlamalarda bir daqiqa.",
        glance="30 soniyada hammasi",
        cards=[("12", "ta rasm", "Oltita oq va oltita qora dona: shoh, farzin, ruh, fil, ot, piyoda."),
               ("wK", "aniq fayl nomlari", "Rang uchun w yoki b, keyin dona uchun K Q R B N P: wK.svg … bP.svg."),
               ("SVG", "yoki PNG", "O‘n ikkalasi ham bir xil formatda. SVG istalgan o‘lchamda aniq turadi; PNG kamida 256 px bo‘lsin."),
               ("1:1", "kvadrat, shaffof", "Har bir rasm fonsiz kvadrat bo‘lsin, dona uni deyarli to‘ldirsin.")],
        steps_h="Bosqichma-bosqich",
        steps=[("O‘n ikkita donani tayyorlang", "Ularni istalgan vektor yoki rasm muharririda chizing (Inkscape, Figma, Illustrator, Affinity, Photopea …) yoki foydalanishga haqqingiz bo‘lgan rasmdan boshlang. Har bir donani alohida, fonsiz kvadrat rasm qilib eksport qiling."),
               ("Fayllarni aniq nomlang", "Birinchi harf <b>w</b> (oq) yoki <b>b</b> (qora), ikkinchi harf dona: <b>K Q R B N P</b>. Ya’ni <b>wK.svg</b> — oq shoh, <b>bN.svg</b> — qora ot."),
               ("Hammasini bir joyga qo‘ying", "O‘n ikkalasini bitta papkaga joylang: hammasi <b>.svg</b> yoki hammasi <b>.png</b>. Aralash formatni dastur qabul qilmaydi."),
               ("To‘plamni MultiP-awn’ga qo‘shing", "<b>Sozlamalar → Taxta va donalar → Dona to‘plami</b> bo‘limini oching, <b>O‘zingiznikini qo‘shish</b> tugmasini bosing va o‘n ikkala faylni birdan tanlang (Mac’da <b>⌘A</b>, Windows va Linux’da <b>Ctrl+A</b>)."),
               ("Nom bering va saqlang", "Nom yozing (harf, raqam va chiziqcha, 24 belgigacha) va <b>Saqlash</b> ni bosing. Taxta darhol sizning to‘plamingizga o‘tadi. Keyin o‘chirmoqchi bo‘lsangiz, Sozlamalarda uni tanlab <b>O‘chirish</b> ni bosing.")],
        mock_row="Dona to‘plami", mock_add="O‘zingiznikini qo‘shish", mock_you="sizning to‘plam",
        names_h="O‘n ikkita fayl nomi",
        names_p="Avval rang, keyin dona. Katta harflar odat bo‘yicha; dastur kichik harflarni ham qabul qiladi.",
        fmt_h="Qaysi format?",
        svg_h="SVG — tavsiya etiladi", svg=["Taxtaning har qanday o‘lchamida aniq.", "<code>viewBox</code> bo‘lishi shart, masalan <code>viewBox=\"0 0 45 45\"</code>, va kvadrat bo‘lsin.", "Hammasi fayl ichida bo‘lsin: tashqi rasm, veb-shrift yoki skript bo‘lmasin (xavfsizlik uchun bloklanadi). Matnni konturga aylantiring.", "Har bir fayl 1,5 MB gacha."],
        png_h="PNG — bu ham mumkin", png=["Fonsiz haqiqiy PNG, nomi o‘zgartirilgan JPG emas.", "Kvadrat, kamida 256 × 256 px; katta taxta uchun 512 × 512 eng yaxshi.", "Har bir fayl 1,5 MB gacha."],
        no="Qo‘llab-quvvatlanmaydi: JPG, WebP, GIF (shaffoflik yo‘q yoki qabul qilinmaydi).",
        tips_h="Chiroyli chiqishi uchun",
        tips=["O‘n ikkalasi bir xil o‘lcham, bir xil chekka (taxminan 3–5 %) va bir xil taglik chizig‘ida bo‘lsin, shunda donalar tekis turadi.", "Oq donalar och rangda va to‘q kontur bilan, qora donalar to‘q rangda va och chekka bilan bo‘lsin; ular och va to‘q kataklarda ham yaxshi ko‘rinsin.", "Ulashishdan oldin to‘plamni och va to‘q taxta rangida sinab ko‘ring (Sozlamalar → Taxta va donalar)."],
        trouble_h="Nimadir xato ketsa",
        trouble=[("“Fayl nomlarini tekshiring…”", "Fayl yetishmaydi yoki noto‘g‘ri nomlangan; xabarda qaysi ekani ko‘rsatiladi. 4-sahifadagi aynan o‘n ikkita nom kerak."),
                 ("“Use twelve .svg … not a mix”", "Ba’zi fayllar SVG, ba’zilari PNG. Hammasini bir formatda eksport qiling."),
                 ("“… is too big”", "Fayl 1,5 MB dan katta. Chizmani soddalashtiring yoki PNG’ni kichikroq eksport qiling."),
                 ("“… is not a PNG image”", "Fayl faqat qayta nomlangan. Muharrirda ochib, haqiqiy PNG eksport qiling."),
                 ("“That name is taken”", "Ichki to‘plamlarni almashtirib bo‘lmaydi. Boshqa nom tanlang; o‘z to‘plamingiz nomini qayta ishlatsangiz, u almashadi."),
                 ("Xira yoki mayda donalar", "PNG juda kichik, yoki rasm kvadrat emas / chekkasi katta. SVG ishlating yoki chekkasi kichik 512 px kvadrat qiling.")],
        share_h="To‘plamni ulashish",
        share="O‘n ikkala faylni zip qilib do‘stingizga yuboring. U 4- va 5-bosqichni bajaradi va aynan sizning to‘plamingizni oladi.",
        rights="Faqat o‘zingiz chizgan yoki foydalanishga haqqingiz bo‘lgan rasmlardan foydalaning. MultiP-awn bepul va notijorat.",
        page="Sahifa",
    ),
    "ru": dict(
        lang="ru", ver="Руководство для MultiP-awn 0.1.5",
        title="Свой набор<br>фигур", sub="Короткая инструкция по шагам. Без программирования и лишних программ: двенадцать картинок и минута в настройках.",
        glance="Всё за 30 секунд",
        cards=[("12", "картинок", "Шесть белых и шесть чёрных фигур: король, ферзь, ладья, слон, конь, пешка."),
               ("wK", "точные имена файлов", "w или b — цвет, затем K Q R B N P — фигура: wK.svg … bP.svg."),
               ("SVG", "или PNG", "Все двенадцать в одном формате. SVG чёткий при любом размере; PNG — не меньше 256 px."),
               ("1:1", "квадрат, прозрачный", "Каждая картинка — квадрат без фона, фигура занимает его почти целиком.")],
        steps_h="Шаг за шагом",
        steps=[("Подготовьте двенадцать фигур", "Нарисуйте их в любом векторном или графическом редакторе (Inkscape, Figma, Illustrator, Affinity, Photopea …) или возьмите рисунки, которые вам разрешено использовать. Экспортируйте каждую фигуру отдельным квадратным изображением с прозрачным фоном."),
               ("Назовите файлы точно", "Первая буква <b>w</b> (белая) или <b>b</b> (чёрная), вторая — фигура: <b>K Q R B N P</b>. То есть <b>wK.svg</b> — белый король, <b>bN.svg</b> — чёрный конь."),
               ("Соберите вместе", "Положите все двенадцать в одну папку: все <b>.svg</b> или все <b>.png</b>. Смесь форматов не принимается."),
               ("Добавьте набор в MultiP-awn", "Откройте <b>Настройки → Доска и фигуры → Набор фигур</b>, нажмите <b>Добавить свой</b> и выберите сразу все двенадцать файлов (<b>⌘A</b> на Mac, <b>Ctrl+A</b> на Windows и Linux)."),
               ("Назовите и сохраните", "Введите имя (буквы, цифры и дефисы, до 24 символов) и нажмите <b>Сохранить</b>. Доска сразу переключится на ваш набор. Чтобы удалить его позже, выберите набор в настройках и нажмите <b>Удалить</b>.")],
        mock_row="Набор фигур", mock_add="Добавить свой", mock_you="ваш набор",
        names_h="Двенадцать имён файлов",
        names_p="Сначала цвет, потом фигура. Принято писать заглавными; строчные приложение тоже принимает.",
        fmt_h="Какой формат?",
        svg_h="SVG — рекомендуется", svg=["Чётко при любом размере доски.", "Нужен <code>viewBox</code>, например <code>viewBox=\"0 0 45 45\"</code>, и квадратная форма.", "Всё внутри файла: без внешних картинок, веб-шрифтов и скриптов (они блокируются из соображений безопасности). Текст переведите в кривые.", "До 1,5 МБ на файл."],
        png_h="PNG — тоже подходит", png=["Настоящий PNG с прозрачным фоном, а не переименованный JPG.", "Квадрат, не меньше 256 × 256 px; для больших досок лучше 512 × 512.", "До 1,5 МБ на файл."],
        no="Не поддерживаются: JPG, WebP, GIF (нет прозрачности или не принимаются).",
        tips_h="Чтобы выглядело отлично",
        tips=["Сделайте все двенадцать одного размера, с одинаковым отступом (около 3–5 %) и одной базовой линией — тогда фигуры стоят ровно.", "Белые фигуры — светлые с тёмным контуром, чёрные — тёмные со светлым краем; они должны хорошо читаться и на светлых, и на тёмных клетках.", "Перед тем как делиться, проверьте набор на светлой и тёмной доске (Настройки → Доска и фигуры)."],
        trouble_h="Если что-то пошло не так",
        trouble=[("«Проверьте имена файлов…»", "Файла не хватает или он назван неверно; в сообщении перечислены такие файлы. Нужны ровно двенадцать имён со страницы 4."),
                 ("“Use twelve .svg … not a mix”", "Часть файлов SVG, часть PNG. Экспортируйте все в одном формате."),
                 ("“… is too big”", "Файл больше 1,5 МБ. Упростите рисунок или экспортируйте PNG поменьше."),
                 ("“… is not a PNG image”", "Файл просто переименован. Откройте его в редакторе и экспортируйте настоящий PNG."),
                 ("“That name is taken”", "Встроенные наборы заменить нельзя. Выберите другое имя; имя вашего собственного набора можно использовать повторно — он заменится."),
                 ("Размытые или мелкие фигуры", "PNG слишком маленький, либо картинка не квадратная или с большими пустыми полями. Используйте SVG или квадрат 512 px с небольшим отступом.")],
        share_h="Как поделиться набором",
        share="Заархивируйте двенадцать файлов и отправьте другу. Он выполнит шаги 4 и 5 и получит ваш набор.",
        rights="Используйте только рисунки, которые вы сделали сами или имеете право использовать. MultiP-awn бесплатен и некоммерческий.",
        page="Стр.",
    ),
}

CSS = """
@page { size: A4; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact }
:root { --bg:#312e2b; --panel:#262421; --panel2:#1f1e1c; --raise:#3c3936; --line:#3d3a37; --text:#f0eeeb; --muted:#aeaba6; --dim:#807d78;
        --green:#81b64c; --green-hi:#95c95f; --green-edge:#5c8a2f; --sql:#ebecd0; --sqd:#739552 }
html { font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, "SF Pro Text", Roboto, Helvetica, Arial, sans-serif; color: var(--text); font-size: 10.2pt; line-height: 1.45 }
body { background: var(--bg) }
.page { width: 210mm; height: 297mm; padding: 17mm 17mm 15mm; background: var(--bg); position: relative; overflow: hidden; page-break-after: always; display: flex; flex-direction: column }
.page:last-child { page-break-after: auto }
h1 { font-size: 40pt; line-height: 1.04; font-weight: 800; letter-spacing: -.02em }
h2 { font-size: 21pt; font-weight: 800; letter-spacing: -.01em; margin-bottom: 4mm }
h3 { font-size: 12pt; font-weight: 700 }
b { font-weight: 700; color: #fff }
code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: .86em; background: var(--panel2); border: 1px solid var(--line); border-radius: 5px; padding: 0 4px; color: var(--green-hi) }
.muted { color: var(--muted) }
.eyebrow { color: var(--green); font-weight: 700; letter-spacing: .12em; text-transform: uppercase; font-size: 8.5pt; margin-bottom: 2mm }
.foot { margin-top: auto; padding-top: 5mm; display: flex; justify-content: space-between; color: var(--dim); font-size: 8.5pt }
.brand { display: flex; align-items: center; gap: 3mm; font-weight: 800; font-size: 13pt }
.brand img { width: 11mm; height: 11mm; border-radius: 3mm }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 4mm; padding: 5mm }
svg.pc { width: 100%; height: 100%; display: block }
svg.pc.w { --f:#f6f3ec; --s:#2b2825; --e:#2b2825; fill: var(--f); stroke: var(--s) }
svg.pc.b { --f:#4b4743; --s:#141312; --e:#f6f3ec; fill: var(--f); stroke: var(--s) }
.strip { display: grid; grid-template-columns: repeat(8, 1fr); border-radius: 4mm; overflow: hidden; box-shadow: 0 6mm 14mm rgb(0 0 0 / .35) }
.sq { aspect-ratio: 1 }
.sq.l { background: var(--sql) } .sq.d { background: var(--sqd) }
/* cover */
.cover { justify-content: space-between }
.cover .sub { color: var(--muted); font-size: 14pt; line-height: 1.45; max-width: 140mm; margin-top: 6mm }
.cover .tag { display: inline-block; margin-top: 8mm; background: var(--green); color: #14210a; font-weight: 800; border-radius: 3mm; padding: 2.4mm 5mm; box-shadow: 0 1.2mm 0 var(--green-edge) }
/* at a glance */
.cards { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm }
.cards .card .big { font-size: 30pt; font-weight: 800; color: var(--green); line-height: 1 }
.cards .card .lab { font-weight: 700; font-size: 12.5pt; margin: 1mm 0 2mm }
.cards .card p { color: var(--muted) }
/* steps */
.step { display: grid; grid-template-columns: 11mm 1fr; gap: 4mm; align-items: start; margin-bottom: 4.6mm }
.num { width: 11mm; height: 11mm; border-radius: 50%; background: var(--green); color: #14210a; font-weight: 800; font-size: 14pt; display: grid; place-items: center; box-shadow: 0 1mm 0 var(--green-edge) }
.step p { color: var(--muted); margin-top: .8mm }
/* settings mock */
.mock { background: var(--panel); border: 1px solid var(--line); border-radius: 4mm; padding: 4.5mm; margin-top: 2mm }
.mock .row { color: var(--muted); font-weight: 600; font-size: 9.5pt; margin-bottom: 2.6mm }
.mock .tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 3mm }
.tile { background: var(--raise); border-radius: 3mm; padding: 2mm; border: 2px solid transparent; display: grid; justify-items: center; gap: 1mm; font-size: 7.5pt; color: var(--muted) }
.tile .sqs { width: 100%; aspect-ratio: 1; border-radius: 2mm; display: grid; place-items: center; background: conic-gradient(var(--sqd) 25%, var(--sql) 0 50%, var(--sqd) 0 75%, var(--sql) 0) }
.tile .sqs svg { width: 80%; height: 80% }
.tile.add { border: 2px dashed var(--green); background: rgb(129 182 76 / .1); color: var(--green-hi); font-weight: 700 }
.tile.add .plus { font-size: 22pt; font-weight: 300; line-height: 1; width: 100%; aspect-ratio: 1; display: grid; place-items: center }
.tile.you { border-color: var(--green) }
/* names grid */
.names { display: grid; grid-template-columns: repeat(6, 1fr); gap: 3mm; margin: 2.5mm 0 4.5mm }
.names .n { background: var(--panel); border: 1px solid var(--line); border-radius: 3mm; padding: 2mm; text-align: center }
.names .n .im { width: 100%; aspect-ratio: 1; border-radius: 2mm; display: grid; place-items: center }
.names .n .im svg { width: 82%; height: 82% }
.names .n .im.l { background: var(--sql) } .names .n .im.d { background: var(--sqd) }
.names .n .fn { font-family: ui-monospace, "SF Mono", Menlo, monospace; font-weight: 700; color: var(--green-hi); margin-top: 1.4mm; font-size: 9pt }
.names .n .nm { color: var(--dim); font-size: 7.3pt }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm }
.two ul, .tips ul { list-style: none }
.two li, .tips li { padding-left: 5mm; position: relative; color: var(--muted); margin-top: 1.6mm }
.two li::before, .tips li::before { content: ""; position: absolute; left: 0; top: .58em; width: 2.2mm; height: 2.2mm; border-radius: 50%; background: var(--green) }
.two h3 { color: var(--green-hi); margin-bottom: 1mm }
.no { margin-top: 3mm; color: var(--dim); font-size: 9.5pt }
.tips { margin-top: 3.5mm }
/* trouble */
.tr { display: grid; grid-template-columns: 52mm 1fr; gap: 5mm; padding: 3.2mm 0; border-top: 1px solid var(--line) }
.tr:first-of-type { border-top: 0 }
.tr .k { font-weight: 700 }
.tr .v { color: var(--muted) }
.share { margin-top: 6mm; display: grid; grid-template-columns: 1fr; gap: 3mm }
.share .card { background: rgb(129 182 76 / .1); border-color: var(--green-edge) }
.rights { color: var(--dim); font-size: 9pt; margin-top: 3mm }
.demo { transform: rotate(-4deg) }
"""


def page(t, n, body):
    return '<section class="page">%s<div class="foot"><span>MultiP-awn · %s</span><span>%s %d</span></div></section>' % (body, t["ver"], t["page"], n)


def build(lang):
    t = T[lang]
    full = FULL[lang]
    cover = '<section class="page cover"><div><div class="brand"><img src="data:image/png;base64,%s" alt="">MultiP-awn</div></div>' % ICON
    cover += '<div><div class="eyebrow">%s</div><h1>%s</h1><p class="sub">%s</p><span class="tag">SVG · PNG · 12</span></div>' % (t["ver"], t["title"], t["sub"])
    cover += '<div>%s</div></section>' % board_strip()

    glance = '<div class="eyebrow">1 / 4</div><h2>%s</h2><div class="cards">%s</div>' % (
        t["glance"], "".join('<div class="card"><div class="big">%s</div><div class="lab">%s</div><p>%s</p></div>' % c for c in t["cards"]))
    glance += '<div style="margin-top:7mm">%s</div>' % board_strip()

    steps = "".join('<div class="step"><div class="num">%d</div><div><h3>%s</h3><p>%s</p></div></div>' % (i + 1, h, p) for i, (h, p) in enumerate(t["steps"]))
    tiles = "".join('<div class="tile"><div class="sqs">%s</div>%s</div>' % (pc("w", p), n) for p, n in (("N", "Classic"), ("Q", "Alpha"), ("R", "Merida")))
    tiles += '<div class="tile you"><div class="sqs">%s</div>%s</div>' % (pc("b", "N"), t["mock_you"])
    tiles += '<div class="tile add"><div class="plus">+</div>%s</div>' % t["mock_add"]
    mock = '<div class="mock"><div class="row">%s</div><div class="tiles">%s</div></div>' % (t["mock_row"], tiles)
    stepsp = '<div class="eyebrow">2 / 4</div><h2>%s</h2>%s%s' % (t["steps_h"], steps, mock)

    names = ""
    for i, (c, p) in enumerate(NAMES):
        names += '<div class="n"><div class="im %s">%s</div><div class="fn">%s%s.svg</div><div class="nm">%s %s</div></div>' % (
            "l" if i % 2 == 0 else "d", pc(c, p), c, p, full[c], full[p])
    svg = "".join("<li>%s</li>" % x for x in t["svg"])
    png = "".join("<li>%s</li>" % x for x in t["png"])
    tips = "".join("<li>%s</li>" % x for x in t["tips"])
    fmt = ('<div class="eyebrow">3 / 4</div><h2>%s</h2><p class="muted">%s</p><div class="names">%s</div>'
           '<h2 style="font-size:17pt">%s</h2><div class="two"><div class="card"><h3>%s</h3><ul>%s</ul></div><div class="card"><h3>%s</h3><ul>%s</ul></div></div>'
           '<p class="no">%s</p><div class="tips card"><h3>%s</h3><ul>%s</ul></div>') % (
        t["names_h"], t["names_p"], names, t["fmt_h"], t["svg_h"], svg, t["png_h"], png, t["no"], t["tips_h"], tips)

    tr = "".join('<div class="tr"><div class="k">%s</div><div class="v">%s</div></div>' % x for x in t["trouble"])
    last = ('<div class="eyebrow">4 / 4</div><h2>%s</h2><div class="card" style="padding:2mm 5mm">%s</div>'
            '<div class="share"><div class="card"><h3>%s</h3><p class="muted" style="margin-top:1mm">%s</p></div></div><p class="rights">%s</p>') % (
        t["trouble_h"], tr, t["share_h"], t["share"], t["rights"])

    html = '<!doctype html><html lang="%s"><head><meta charset="utf-8"><title>MultiP-awn</title><style>%s</style></head><body>' % (lang, CSS)
    html += '<svg width="0" height="0" style="position:absolute"><defs>%s</defs></svg>' % SYMBOLS
    html += cover + page(t, 2, glance) + page(t, 3, stepsp) + page(t, 4, fmt) + page(t, 5, last) + "</body></html>"
    return html


def main(langs):
    scratch = tempfile.mkdtemp(prefix="guide-")
    for lang in langs:
        h = os.path.join(HERE, "guide-%s.html" % lang)
        open(h, "w", encoding="utf-8").write(build(lang))
        pdf = os.path.join(OUT, "MultiP-awn-Piece-Set-Guide-%s.pdf" % lang.upper())
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--user-data-dir=" + os.path.join(scratch, lang), "--no-pdf-header-footer",
                        "--run-all-compositor-stages-before-draw", "--print-to-pdf=" + pdf, "file://" + h], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
        print("wrote", pdf, os.path.getsize(pdf) // 1024, "KB")


if __name__ == "__main__":
    main(sys.argv[1:] or ["en", "uz", "ru"])
