from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1200, 630
BG = (15, 17, 23)
ACCENT = (124, 156, 255)
WHITE = (245, 247, 255)
MUTED = (154, 163, 178)
CARD = (23, 27, 37)

REG = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
def f(size):
    return ImageFont.truetype(REG, size)

img = Image.new("RGB", (W, H), BG)

# 부드러운 원형 광원 (오른쪽 위)
glow = Image.new("L", (W, H), 0)
gd = ImageDraw.Draw(glow)
gd.ellipse([W - 380, -260, W + 260, 380], fill=70)
glow = glow.filter(ImageFilter.GaussianBlur(120))
img.paste(Image.new("RGB", (W, H), (40, 60, 130)), (0, 0), glow)
d = ImageDraw.Draw(img)

# 왼쪽 액센트 바
d.rounded_rectangle([64, 96, 76, 520], radius=6, fill=ACCENT)

# 로고 마크 (둥근 사각형 + 퀵)
d.rounded_rectangle([104, 96, 200, 192], radius=26, fill=CARD)
d.rounded_rectangle([104, 96, 200, 192], radius=26, outline=(60, 72, 110), width=2)
logo = f(52)
b = d.textbbox((0, 0), "퀵", font=logo)
d.text((152 - (b[2] - b[0]) / 2 - b[0], 144 - (b[3] - b[1]) / 2 - b[1]), "퀵", font=logo, fill=ACCENT)

# 주소 (오른쪽 위)
url_font = f(30)
tb = d.textbbox((0, 0), "tools.hancum.com", font=url_font)
d.text((W - 104 - (tb[2] - tb[0]), 144 - (tb[3] - tb[1]) / 2 - tb[1]), "tools.hancum.com", font=url_font, fill=(120, 132, 155))

# 제목
title_font = f(104)
d.text((104, 236), "퀵생활도구", font=title_font, fill=WHITE, stroke_width=2, stroke_fill=WHITE)

# 부제
sub_font = f(50)
d.text((108, 386), "로그인 없이 3초, 생활 계산기 6종", font=sub_font, fill=ACCENT)

# 도구 칩
chip_font = f(30)
chips = ["환율", "단위", "정산", "글자 수", "랜덤", "작명"]
x, y = 108, 486
for c in chips:
    tb = d.textbbox((0, 0), c, font=chip_font)
    w = tb[2] - tb[0]
    pad = 26
    d.rounded_rectangle([x, y, x + w + pad * 2, y + 62], radius=31, fill=CARD, outline=(48, 56, 82), width=2)
    d.text((x + pad - tb[0], y + 31 - (tb[3] - tb[1]) / 2 - tb[1]), c, font=chip_font, fill=MUTED)
    x += w + pad * 2 + 14

img.save("public/og-image.png", optimize=True)
print("saved", img.size)
