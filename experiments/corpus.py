"""Independent DOCX fixtures; requires python-docx. Run from an isolated lab directory."""
from docx import Document
from docx.shared import Mm
from docx.enum.text import WD_BREAK
for n in [10,50,150,300,500]:
    doc=Document()
    section=doc.sections[0]
    section.page_width=Mm(210)
    section.page_height=Mm(297)
    section.header.paragraphs[0].text="Le passage"
    section.footer.paragraphs[0].text="Essai Core"
    for i in range(n):
        if i:doc.add_page_break()
        doc.add_heading(f"Chapitre {i+1}",1)
        p=doc.add_paragraph("Après un ")
        p.add_run("ascenceur").bold=True
        p.add_run(" émotionnel, l’étage s’ouvre.").italic=True
        for j in range(4):
            doc.add_paragraph("Au-delà des vitres, les maisons s’allumaient une à une. Il attendait le dernier départ. "*5)
        if i==0:doc.add_table(rows=1,cols=1).cell(0,0).text="Témoin"
    doc.save(f"{n}.docx")
