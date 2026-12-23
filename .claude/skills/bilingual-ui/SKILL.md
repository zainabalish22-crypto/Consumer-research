---
name: bilingual-ui
description: Asdaa Lab's Arabic and English rules. Use whenever adding or changing any user-facing text, page, component, form, email, export, Excel or Word file, or chart label.
---
# Bilingual UI

Every screen, message and file exists in Arabic and English, and Arabic reads right to left.

1. **Strings:** no user-facing text in components. Add each string to both `messages/en.json` and `messages/ar.json` under the same key, and read it with next-intl.
2. **Direction:** lay out with logical sides (start and end), not left and right, so the page mirrors in Arabic. Icons that point (arrows, chevrons) flip in Arabic.
3. **Fonts:** Arabic uses Noto Kufi Arabic and IBM Plex Sans Arabic, as elsewhere on the site.
4. **Numbers and counts:** Arabic sentences avoid number and noun agreement ("بلغ عدد ... N"), so they read correctly for any count.
5. **Files:** CSV files are UTF-8 with a byte-order mark so Excel shows Arabic; Excel sheets and Word documents with Arabic text are set right to left.
6. **Studies:** each study is in one language; a second language is a duplicate, translated.
7. **Check:** open the changed screen at both `/en/...` and `/ar/...` before reporting done.
