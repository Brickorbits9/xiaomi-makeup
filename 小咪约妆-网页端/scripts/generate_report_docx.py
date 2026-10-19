from __future__ import annotations

import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs" / "小咪约妆_MVP项目报告书.md"
OUTPUT = ROOT / "docs" / "小咪约妆_MVP项目报告书.docx"

# Preset: standard_business_brief. Header pattern: editorial_cover.
# Named override: Makeup Tool Sunny Pasture Palette.
INK = "344047"
SKY = "8FC6D8"
SKY_DEEP = "5F93AA"
SKY_LIGHT = "E3F1F4"
SAGE = "8EAD78"
SAGE_DEEP = "55715A"
YELLOW = "E7C86F"
WARM_WHITE = "F7F2E8"
CORAL = "D98572"
SECONDARY = "66747A"
BORDER = "D5DDD6"
ERROR = "B96355"
WHITE = "FFFFFF"
TABLE_WIDTH_DXA = 9360
TABLE_INDENT_DXA = 120
CELL_MARGIN = {"top": 80, "bottom": 80, "start": 120, "end": 120}


def set_run_font(run, size=None, color=INK, bold=None, italic=None, latin="Calibri", east_asia="Hiragino Sans GB"):
    run.font.name = latin
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:ascii"), latin)
    run._element.rPr.rFonts.set(qn("w:hAnsi"), latin)
    run._element.rPr.rFonts.set(qn("w:cs"), latin)
    run._element.rPr.rFonts.set(qn("w:eastAsia"), east_asia)
    if size is not None:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.find(qn("w:tcMar"))
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for key, value in CELL_MARGIN.items():
        node = tc_mar.find(qn(f"w:{key}"))
        if node is None:
            node = OxmlElement(f"w:{key}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_borders(table, color=BORDER, size="6"):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        element = borders.find(qn(f"w:{edge}"))
        if element is None:
            element = OxmlElement(f"w:{edge}")
            borders.append(element)
        element.set(qn("w:val"), "single")
        element.set(qn("w:sz"), size)
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)


def set_table_geometry(table, widths):
    assert sum(widths) == TABLE_WIDTH_DXA
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    tbl_pr = table._tbl.tblPr
    for tag, attrs in (
        ("w:tblW", {"w:w": str(TABLE_WIDTH_DXA), "w:type": "dxa"}),
        ("w:tblInd", {"w:w": str(TABLE_INDENT_DXA), "w:type": "dxa"}),
        ("w:tblLayout", {"w:type": "fixed"}),
    ):
        node = tbl_pr.find(qn(tag))
        if node is None:
            node = OxmlElement(tag)
            tbl_pr.append(node)
        for key, value in attrs.items():
            node.set(qn(key), value)
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        cant_split = OxmlElement("w:cantSplit")
        row._tr.get_or_add_trPr().append(cant_split)
        for index, cell in enumerate(row.cells):
            tc_w = cell._tc.get_or_add_tcPr().get_or_add_tcW()
            tc_w.set(qn("w:w"), str(widths[index]))
            tc_w.set(qn("w:type"), "dxa")
            set_cell_margins(cell)


def add_page_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instruction, separate, end])
    set_run_font(run, size=9, color=SECONDARY)


def add_numbering(document):
    numbering = document.part.numbering_part.element

    def build(abstract_id, num_id, kind):
        abstract = OxmlElement("w:abstractNum")
        abstract.set(qn("w:abstractNumId"), str(abstract_id))
        multi = OxmlElement("w:multiLevelType")
        multi.set(qn("w:val"), "singleLevel")
        abstract.append(multi)
        level = OxmlElement("w:lvl")
        level.set(qn("w:ilvl"), "0")
        start = OxmlElement("w:start")
        start.set(qn("w:val"), "1")
        level.append(start)
        num_fmt = OxmlElement("w:numFmt")
        num_fmt.set(qn("w:val"), "bullet" if kind == "bullet" else "decimal")
        level.append(num_fmt)
        lvl_text = OxmlElement("w:lvlText")
        lvl_text.set(qn("w:val"), "•" if kind == "bullet" else "%1.")
        level.append(lvl_text)
        lvl_jc = OxmlElement("w:lvlJc")
        lvl_jc.set(qn("w:val"), "left")
        level.append(lvl_jc)
        p_pr = OxmlElement("w:pPr")
        tabs = OxmlElement("w:tabs")
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "num")
        tab.set(qn("w:pos"), "720")
        tabs.append(tab)
        p_pr.append(tabs)
        ind = OxmlElement("w:ind")
        ind.set(qn("w:left"), "720")
        ind.set(qn("w:hanging"), "360")
        p_pr.append(ind)
        level.append(p_pr)
        r_pr = OxmlElement("w:rPr")
        color = OxmlElement("w:color")
        color.set(qn("w:val"), SAGE_DEEP if kind == "bullet" else INK)
        r_pr.append(color)
        level.append(r_pr)
        abstract.append(level)
        numbering.append(abstract)
        num = OxmlElement("w:num")
        num.set(qn("w:numId"), str(num_id))
        abs_id = OxmlElement("w:abstractNumId")
        abs_id.set(qn("w:val"), str(abstract_id))
        num.append(abs_id)
        numbering.append(num)

    build(91, 91, "bullet")
    build(92, 92, "decimal")
    return 91, 92


def apply_num(paragraph, num_id):
    p_pr = paragraph._p.get_or_add_pPr()
    num_pr = OxmlElement("w:numPr")
    ilvl = OxmlElement("w:ilvl")
    ilvl.set(qn("w:val"), "0")
    num = OxmlElement("w:numId")
    num.set(qn("w:val"), str(num_id))
    num_pr.extend([ilvl, num])
    p_pr.append(num_pr)
    paragraph.paragraph_format.space_after = Pt(8)
    paragraph.paragraph_format.line_spacing = 1.167


def add_num_instance(document, abstract_id, num_id):
    numbering = document.part.numbering_part.element
    num = OxmlElement("w:num")
    num.set(qn("w:numId"), str(num_id))
    abs_id = OxmlElement("w:abstractNumId")
    abs_id.set(qn("w:val"), str(abstract_id))
    num.append(abs_id)
    override = OxmlElement("w:lvlOverride")
    override.set(qn("w:ilvl"), "0")
    start_override = OxmlElement("w:startOverride")
    start_override.set(qn("w:val"), "1")
    override.append(start_override)
    num.append(override)
    numbering.append(num)


def add_inline(paragraph, text, size=11, color=INK):
    pattern = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`)")
    for part in pattern.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2])
            set_run_font(run, size=size, color=color, bold=True)
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            set_run_font(run, size=size - 0.5, color=ERROR, latin="SFMono-Regular", east_asia="Hiragino Sans GB")
        else:
            run = paragraph.add_run(part)
            set_run_font(run, size=size, color=color)


def style_document(document):
    section = document.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)
    section.different_first_page_header_footer = True

    normal = document.styles["Normal"]
    normal.font.name = "Calibri"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Hiragino Sans GB")
    normal.font.size = Pt(11)
    normal.font.color.rgb = RGBColor.from_string(INK)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.10

    tokens = {
        "Heading 1": (16, INK, 16, 8),
        "Heading 2": (13, ERROR, 12, 6),
        "Heading 3": (12, INK, 8, 4),
    }
    for name, (size, color, before, after) in tokens.items():
        style = document.styles[name]
        style.font.name = "Calibri"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
        style._element.rPr.rFonts.set(qn("w:eastAsia"), "Hiragino Sans GB")
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string(color)
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.keep_together = True

    header = section.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
    hp.paragraph_format.space_after = Pt(0)
    run = hp.add_run("小咪约妆  |  MVP 项目报告书")
    set_run_font(run, size=9, color=SECONDARY, bold=True)
    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    fp.paragraph_format.space_after = Pt(0)
    prefix = fp.add_run("内部交付文档  ·  ")
    set_run_font(prefix, size=9, color=SECONDARY)
    add_page_field(fp)


def add_cover(document):
    for _ in range(3):
        document.add_paragraph()
    kicker = document.add_paragraph()
    kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    kicker.paragraph_format.space_after = Pt(18)
    run = kicker.add_run("产品 · 设计 · 技术 · 验收")
    set_run_font(run, size=11, color=ERROR, bold=True)

    motif = document.add_paragraph()
    motif.alignment = WD_ALIGN_PARAGRAPH.CENTER
    motif.paragraph_format.space_after = Pt(20)
    run = motif.add_run("◯   ╱   ✦")
    set_run_font(run, size=22, color=SKY_DEEP)

    title = document.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(8)
    run = title.add_run("小咪约妆")
    set_run_font(run, size=30, color=INK, bold=True)

    subtitle = document.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.paragraph_format.space_after = Pt(36)
    run = subtitle.add_run("MVP 项目报告书")
    set_run_font(run, size=16, color=SECONDARY)

    statement = document.add_paragraph()
    statement.alignment = WD_ALIGN_PARAGRAPH.CENTER
    statement.paragraph_format.left_indent = Inches(0.55)
    statement.paragraph_format.right_indent = Inches(0.55)
    statement.paragraph_format.space_after = Pt(42)
    run = statement.add_run("帮助用户查看本地妆容作品、筛选化妆师并获取经本人授权公开联系方式的轻量微信小程序")
    set_run_font(run, size=11.5, color=INK)

    for label, value in (
        ("版本", "1.1"),
        ("日期", "2026-08-05"),
        ("默认试点", "广州大学城"),
        ("交付状态", "核心代码与自动化构建通过 · 微信真机项待发布前确认"),
    ):
        p = document.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(5)
        r1 = p.add_run(f"{label}  ")
        set_run_font(r1, size=10, color=SECONDARY, bold=True)
        r2 = p.add_run(value)
        set_run_font(r2, size=10, color=INK)

    note = document.add_paragraph()
    note.alignment = WD_ALIGN_PARAGRAPH.CENTER
    note.paragraph_format.space_before = Pt(28)
    note.paragraph_format.space_after = Pt(0)
    run = note.add_run("正式、清晰、克制的工具型交付文档")
    set_run_font(run, size=9.5, color=ERROR, italic=True)
    document.add_page_break()


def add_callout(document, text):
    table = document.add_table(rows=1, cols=1)
    set_table_geometry(table, [TABLE_WIDTH_DXA])
    set_table_borders(table, color=SKY, size="4")
    cell = table.cell(0, 0)
    set_cell_shading(cell, SKY_LIGHT)
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_before = Pt(4)
    paragraph.paragraph_format.space_after = Pt(4)
    paragraph.paragraph_format.line_spacing = 1.10
    add_inline(paragraph, text, size=10.5)
    document.add_paragraph().paragraph_format.space_after = Pt(0)


def add_code_block(document, lines):
    table = document.add_table(rows=1, cols=1)
    set_table_geometry(table, [TABLE_WIDTH_DXA])
    set_table_borders(table, color=YELLOW, size="4")
    cell = table.cell(0, 0)
    set_cell_shading(cell, WARM_WHITE)
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    run = p.add_run("\n".join(lines))
    set_run_font(run, size=9, color=INK, latin="SFMono-Regular", east_asia="Hiragino Sans GB")
    document.add_paragraph().paragraph_format.space_after = Pt(0)


def add_markdown_table(document, rows):
    headers = rows[0]
    body = rows[2:]
    cols = len(headers)
    if cols == 2:
        widths = [2700, 6660]
    elif cols == 3:
        widths = [1800, 3780, 3780]
    else:
        base = TABLE_WIDTH_DXA // cols
        widths = [base] * cols
        widths[-1] += TABLE_WIDTH_DXA - sum(widths)
    table = document.add_table(rows=1, cols=cols)
    for index, text in enumerate(headers):
        cell = table.rows[0].cells[index]
        set_cell_shading(cell, SKY_LIGHT)
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        add_inline(p, text, size=9.5)
        for run in p.runs:
            run.bold = True
    header_pr = table.rows[0]._tr.get_or_add_trPr()
    repeat = OxmlElement("w:tblHeader")
    repeat.set(qn("w:val"), "true")
    header_pr.append(repeat)
    for row_data in body:
        cells = table.add_row().cells
        for index, text in enumerate(row_data):
            cell = cells[index]
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.05
            add_inline(p, text, size=9.2)
    set_table_geometry(table, widths)
    set_table_borders(table)
    document.add_paragraph().paragraph_format.space_after = Pt(0)


def parse_table_line(line):
    return [part.strip() for part in line.strip().strip("|").split("|")]


def add_report_body(document, bullet_num_id, decimal_num_id):
    lines = SOURCE.read_text(encoding="utf-8").splitlines()
    skip_meta = {"# 小咪约妆 MVP 项目报告书", "版本：1.1", "日期：2026-08-05", "文档性质：产品、设计、技术与验收交付报告"}
    i = 0
    next_decimal_num_id = 200
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()
        if line in skip_meta or not line:
            i += 1
            continue
        if line.startswith("> "):
            add_callout(document, line[2:])
            i += 1
            continue
        if line.startswith("```"):
            block = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                block.append(lines[i])
                i += 1
            i += 1
            add_code_block(document, block)
            continue
        if line.startswith("|") and i + 1 < len(lines) and lines[i + 1].strip().startswith("|"):
            table_rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_rows.append(parse_table_line(lines[i]))
                i += 1
            add_markdown_table(document, table_rows)
            continue
        if line.startswith("## "):
            p = document.add_paragraph(style="Heading 1")
            add_inline(p, line[3:], size=16, color=INK)
            i += 1
            continue
        if line.startswith("### "):
            p = document.add_paragraph(style="Heading 2")
            add_inline(p, line[4:], size=13, color=ERROR)
            i += 1
            continue
        if line.startswith("#### "):
            p = document.add_paragraph(style="Heading 3")
            add_inline(p, line[5:], size=12, color=INK)
            i += 1
            continue
        if re.match(r"^-\s+", line):
            p = document.add_paragraph()
            apply_num(p, bullet_num_id)
            add_inline(p, re.sub(r"^-\s+", "", line))
            i += 1
            continue
        if re.match(r"^\d+\.\s+", line):
            items = []
            j = i
            while j < len(lines):
                candidate = lines[j].strip()
                if re.match(r"^\d+\.\s+", candidate):
                    items.append(re.sub(r"^\d+\.\s+", "", candidate))
                    j += 1
                    continue
                if not candidate and j + 1 < len(lines) and re.match(r"^\d+\.\s+", lines[j + 1].strip()):
                    j += 1
                    continue
                break
            add_num_instance(document, decimal_num_id, next_decimal_num_id)
            for item in items:
                p = document.add_paragraph()
                apply_num(p, next_decimal_num_id)
                add_inline(p, item)
            next_decimal_num_id += 1
            i = j
            continue
        p = document.add_paragraph()
        add_inline(p, line)
        i += 1


def audit(document):
    section = document.sections[0]
    assert round(section.page_width.inches, 3) == 8.5
    assert round(section.page_height.inches, 3) == 11
    assert all(round(value.inches, 3) == 1.0 for value in (section.top_margin, section.right_margin, section.bottom_margin, section.left_margin))
    assert round(section.header_distance.inches, 3) == 0.492
    assert round(section.footer_distance.inches, 3) == 0.492
    for table in document.tables:
        tbl_pr = table._tbl.tblPr
        assert tbl_pr.find(qn("w:tblW")).get(qn("w:w")) == str(TABLE_WIDTH_DXA)
        assert tbl_pr.find(qn("w:tblInd")).get(qn("w:w")) == str(TABLE_INDENT_DXA)
        assert tbl_pr.find(qn("w:tblLayout")).get(qn("w:type")) == "fixed"
        grid_widths = [int(node.get(qn("w:w"))) for node in table._tbl.tblGrid]
        assert sum(grid_widths) == TABLE_WIDTH_DXA
    for name in ("Normal", "Heading 1", "Heading 2", "Heading 3"):
        style = document.styles[name]
        assert style._element.rPr.rFonts.get(qn("w:eastAsia")) == "Hiragino Sans GB"


def main():
    document = Document()
    style_document(document)
    bullet_num_id, decimal_num_id = add_numbering(document)
    add_cover(document)
    add_report_body(document, bullet_num_id, decimal_num_id)
    document.core_properties.title = "小咪约妆 MVP 项目报告书"
    document.core_properties.subject = "产品、设计、技术与验收交付报告"
    document.core_properties.author = "小咪约妆项目组"
    document.core_properties.keywords = "小咪约妆, 微信小程序, MVP, CloudBase, TypeScript"
    audit(document)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    document.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
