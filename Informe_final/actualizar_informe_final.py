"""Completa el informe SGPBII con el alcance CRUD, diagramas y evidencias E2E."""

from __future__ import annotations

from pathlib import Path
from copy import deepcopy
from textwrap import wrap

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
from docx.table import Table
from docx.text.paragraph import Paragraph
from PIL import Image, ImageDraw, ImageFont
from docx.oxml import OxmlElement

ROOT = Path(__file__).resolve().parent
EVIDENCE = ROOT / "evidencias"
DIAGRAMS = EVIDENCE / "diagramas"
DOCX = ROOT / "Informe de Especificación Técnica - Proyecto Final SGPBII (INF223).docx"
NAVY = "123D6A"
BLUE = "1F5D95"
GOLD = "E8B84C"
INK = "14263D"
MUTED = "53677D"
PALE = "F1F6FB"
WHITE = "FFFFFF"
GREEN = "36765A"
FONT_PATH = Path("C:/Windows/Fonts/arial.ttf")
FONT_BOLD_PATH = Path("C:/Windows/Fonts/arialbd.ttf")


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_BOLD_PATH if bold else FONT_PATH), size)


def wrap_text(draw: ImageDraw.ImageDraw, text: str, max_width: int, f: ImageFont.FreeTypeFont) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = f"{current} {word}".strip()
        if draw.textbbox((0, 0), trial, font=f)[2] <= max_width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def text_block(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], text: str, f: ImageFont.FreeTypeFont, color: str = INK, spacing: int = 8, align: str = "center") -> None:
    x1, y1, x2, y2 = box
    lines = wrap_text(draw, text, x2 - x1 - 36, f)
    heights = [draw.textbbox((0, 0), line, font=f)[3] for line in lines]
    total = sum(heights) + spacing * max(0, len(lines) - 1)
    y = y1 + (y2 - y1 - total) // 2
    for line, height in zip(lines, heights):
        bbox = draw.textbbox((0, 0), line, font=f)
        x = x1 + 18 if align == "left" else x1 + (x2 - x1 - (bbox[2] - bbox[0])) // 2
        draw.text((x, y), line, font=f, fill=f"#{color}")
        y += height + spacing


def canvas(title: str, subtitle: str, width: int = 1800, height: int = 1100) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGB", (width, height), f"#{WHITE}")
    d = ImageDraw.Draw(image)
    d.rectangle((0, 0, width, 155), fill=f"#{NAVY}")
    d.rectangle((0, 150, width, 160), fill=f"#{GOLD}")
    d.text((70, 38), title, font=font(40, True), fill=f"#{WHITE}")
    d.text((72, 98), subtitle, font=font(22), fill="#DCE8F5")
    return image, d


def card(d: ImageDraw.ImageDraw, box: tuple[int, int, int, int], title: str, detail: str = "", fill: str = PALE, outline: str = BLUE, radius: int = 18) -> None:
    d.rounded_rectangle(box, radius=radius, fill=f"#{fill}", outline=f"#{outline}", width=4)
    x1, y1, x2, y2 = box
    if detail:
        d.text(((x1 + x2) // 2, y1 + 22), title, font=font(24, True), fill=f"#{NAVY}", anchor="mt")
        text_block(d, (x1 + 12, y1 + 58, x2 - 12, y2 - 8), detail, font(18), color=INK, spacing=5)
    else:
        text_block(d, box, title, font(23, True), color=NAVY)


def arrow(d: ImageDraw.ImageDraw, start: tuple[int, int], end: tuple[int, int], label: str = "", color: str = BLUE, width: int = 4) -> None:
    d.line([start, end], fill=f"#{color}", width=width)
    import math
    angle = math.atan2(end[1] - start[1], end[0] - start[0])
    length = 16
    p1 = (end[0] - length * math.cos(angle - 0.48), end[1] - length * math.sin(angle - 0.48))
    p2 = (end[0] - length * math.cos(angle + 0.48), end[1] - length * math.sin(angle + 0.48))
    d.polygon([end, p1, p2], fill=f"#{color}")
    if label:
        mx, my = (start[0] + end[0]) // 2, (start[1] + end[1]) // 2
        d.rounded_rectangle((mx - 100, my - 19, mx + 100, my + 20), radius=7, fill=f"#{WHITE}")
        d.text((mx, my), label, font=font(15, True), fill=f"#{INK}", anchor="mm")


def create_diagrams() -> dict[int, Path]:
    DIAGRAMS.mkdir(parents=True, exist_ok=True)
    out: dict[int, Path] = {}

    # DFD nivel 0: contexto y límites del sistema.
    im, d = canvas("Ilustración 1 · DFD Nivel 0", "Contexto del Sistema de Gestión y Seguimiento de Bienestar Integral Institucional")
    card(d, (70, 400, 390, 590), "Beneficiario", "Estudiante · Docente · Administrativo", fill="FFF8E7", outline=GOLD)
    card(d, (675, 380, 1125, 630), "Sistema SGPBII", "Expedientes · informes sociales · atenciones y medidas · documentos · certificaciones · reportes", fill="EAF2FA", outline=NAVY, radius=130)
    card(d, (1410, 280, 1730, 465), "Trabajo Social", "Operación y seguimiento de casos", fill="F1F6FB")
    card(d, (1410, 650, 1730, 835), "RR. HH. / VAE", "Consulta de reportes institucionales", fill="F1F6FB")
    arrow(d, (390, 455), (675, 455), "Solicitud y datos")
    arrow(d, (675, 555), (390, 555), "Medidas y constancia")
    arrow(d, (1410, 365), (1125, 440), "Registro y consulta")
    arrow(d, (1125, 555), (1410, 420), "Historial y certificados")
    arrow(d, (1125, 590), (1410, 720), "Reportes")
    arrow(d, (1410, 780), (1125, 610), "Solicitud de indicadores")
    p = DIAGRAMS / "ilustracion-01-dfd-contexto.png"; im.save(p); out[1] = p

    # DFD nivel 1: procesos declarados y almacenes del informe.
    im, d = canvas("Ilustración 2 · DFD Nivel 1", "Descomposición funcional P1.0–P5.0 y almacenes de datos D1–D4", 1900, 1240)
    actors = [(40, 310, 300, 450, "Beneficiario"), (40, 700, 300, 850, "Trabajo Social"), (1590, 500, 1850, 650, "RR. HH. / VAE")]
    for x1,y1,x2,y2,label in actors: card(d,(x1,y1,x2,y2),label,fill="FFF8E7",outline=GOLD)
    procs = [(390,250,760,405,"P1.0 · Expedientes","Alta, consulta, actualización y eliminación controlada"), (820,250,1190,405,"P2.0 · Informe Social","Evaluación y consentimiento informado"), (390,520,760,675,"P3.0 · Atenciones","Atención, medidas y respaldos médicos"), (820,520,1190,675,"P4.0 · Seguimiento","Alertas de vencimiento de medidas"), (1215,835,1585,990,"P5.0 · Reportes","Indicadores por tipo de población")]
    for x1,y1,x2,y2,t,detail in procs: card(d,(x1,y1,x2,y2),t,detail)
    stores = [(355,950,650,1090,"D1 · Expedientes"),(700,950,995,1090,"D2 · Informes Sociales"),(1045,1030,1340,1170,"D3 · Atenciones y certificaciones"),(1390,1030,1685,1170,"D4 · Documentos médicos")]
    for x1,y1,x2,y2,t in stores: card(d,(x1,y1,x2,y2),t,fill="EDF7F1",outline=GREEN)
    arrow(d,(300,365),(390,320),"Solicitud")
    arrow(d,(300,760),(390,600),"Datos del caso")
    arrow(d,(760,325),(820,325),"Expediente")
    arrow(d,(575,405),(575,520),"Caso abierto")
    arrow(d,(760,595),(820,595),"Eventos")
    arrow(d,(575,675),(500,950),"Registro")
    arrow(d,(1000,405),(850,950),"Informe")
    arrow(d,(1000,675),(1190,835),"Alertas")
    arrow(d,(1190,595),(1300,835),"Medidas")
    arrow(d,(1395,835),(1490,650),"Indicadores")
    arrow(d,(760,600),(1110,1030),"Respaldo")
    arrow(d,(1585,910),(1590,590),"Estadísticas")
    p = DIAGRAMS / "ilustracion-02-dfd-nivel-1.png"; im.save(p); out[2] = p

    # Casos de uso del sistema; CU-01 incluye CRUD del expediente.
    im, d = canvas("Ilustración 3 · Diagrama de casos de uso", "Actores y funcionalidades del SGPBII; P1.0 incluye el CRUD controlado del expediente", 1900, 1240)
    d.rounded_rectangle((360,205,1530,1110),radius=28,fill="#FBFDFF",outline=f"#{NAVY}",width=5)
    d.text((945,225),"Sistema SGPBII",font=font(27,True),fill=f"#{NAVY}",anchor="mt")
    card(d,(50,515,290,660),"Trabajadora Social",fill="FFF8E7",outline=GOLD)
    card(d,(1600,515,1850,660),"RR. HH. / VAE",fill="FFF8E7",outline=GOLD)
    uses=["CU-01 · Gestionar expediente (CRUD)","CU-02 · Elaborar informe social","CU-03 · Validar consentimiento","CU-04 · Registrar atención","CU-05 · Adjuntar documento médico","CU-06 · Generar certificación","CU-07 · Consultar historial","CU-08 · Vigilar medidas y alertas","CU-09 · Cerrar expediente","CU-10 · Generar reportes"]
    ys=[300,390,480,570,660,750,840,930,1020,1110]
    for idx,(label,y) in enumerate(zip(uses,ys)):
        d.rounded_rectangle((485,y-27,1405,y+27),radius=26,fill="#EDF4FA",outline=f"#{BLUE}",width=3)
        d.text((945,y),label,font=font(19,True),fill=f"#{INK}",anchor="mm")
        if idx in (0,1,3,4,5,6,7,8): d.line((290,585,485,y),fill=f"#{MUTED}",width=2)
    d.line((1405,1110,1600,585),fill=f"#{MUTED}",width=3)
    d.line((945,417,945,453),fill=f"#{GREEN}",width=3)
    d.text((980,438),"<<include>>",font=font(15,True),fill=f"#{GREEN}")
    d.line((1405,615,1460,660,1405,705),fill=f"#{GOLD}",width=3)
    d.text((1465,660),"<<extend>>",font=font(15,True),fill=f"#{GOLD}")
    p = DIAGRAMS / "ilustracion-03-casos-de-uso.png"; im.save(p); out[3] = p

    # Modelo conceptual Chen simplificado a las entidades y relaciones descritas.
    im, d = canvas("Ilustración 4 · Modelo conceptual E-R (Chen)", "Entidades principales, cardinalidades y relación M:N de medidas", 1900, 1220)
    entities={"BENEFICIARIO":(100,470,390,630),"EXPEDIENTE":(540,470,830,630),"INFORME SOCIAL":(990,245,1280,405),"ATENCIÓN":(990,700,1280,860),"MEDIDA BIENESTAR":(1490,700,1790,860),"DOCUMENTO MÉDICO":(1490,245,1790,405)}
    for name,box in entities.items(): card(d,box,name,fill="EAF2FA",outline=NAVY,radius=4)
    def diamond(cx:int,cy:int,label:str):
        pts=[(cx,cy-55),(cx+100,cy),(cx,cy+55),(cx-100,cy)]
        d.polygon(pts,fill="#FFF8E7",outline=f"#{GOLD}"); d.line(pts+[pts[0]],fill=f"#{GOLD}",width=3)
        text_block(d,(cx-80,cy-38,cx+80,cy+38),label,font(17,True),color=INK)
    diamond(465,550,"POSEE\n1:N"); arrow(d,(390,550),(365,550),"",width=2); arrow(d,(565,550),(540,550),"",width=2)
    diamond(895,335,"CONTIENE\n1:N"); arrow(d,(830,500),(865,370),"",width=2); arrow(d,(995,335),(990,325),"",width=2)
    diamond(895,780,"REGISTRA\n1:N"); arrow(d,(830,600),(865,760),"",width=2); arrow(d,(995,780),(990,780),"",width=2)
    diamond(1390,780,"APLICA\nM:N"); arrow(d,(1280,780),(1290,780),"",width=2); arrow(d,(1490,780),(1490,780),"",width=2)
    diamond(1390,325,"RESPALDA\n1:N"); arrow(d,(1280,740),(1350,370),"",width=2); arrow(d,(1490,325),(1490,325),"",width=2)
    d.ellipse((115,275,360,355),fill="#FFF8E7",outline=f"#{GOLD}",width=3); d.text((237,315),"teléfonos (multivaluado)",font=font(17),fill=f"#{INK}",anchor="mm")
    d.line((240,355,240,470),fill=f"#{GOLD}",width=3)
    d.ellipse((115,755,360,835),fill="#F7F4FC",outline="#8B70B1",width=3); d.text((237,795),"edad (derivado)",font=font(17),fill=f"#{INK}",anchor="mm"); d.line((240,755,240,630),fill="#8B70B1",width=3)
    p = DIAGRAMS / "ilustracion-04-er-chen.png"; im.save(p); out[4] = p

    # Esquema relacional de las ocho tablas físicas existentes.
    im, d = canvas("Ilustración 5 · Modelo relacional físico", "Esquema MySQL en 3FN: ocho tablas con claves primarias y foráneas", 1900, 1480)
    table_cards=[
      (50,220,475,485,"BENEFICIARIO","PK cedula\nprimer_nombre, primer_apellido\ntipo_poblacion, correo, direccion\nfecha_nac"),
      (520,220,945,485,"TELEFONO_BENEFICIARIO","PK/FK cedula\nPK telefono"),
      (990,220,1415,485,"EXPEDIENTE","PK num_expediente\nfecha_apertura, estado, motivo_cierre\nvia_ingreso, FK cedula"),
      (1460,220,1850,485,"INFORME_SOCIAL","PK num_informe\nfecha_elaboracion, antecedentes\ndiagnostico, recomendaciones\nconsentimiento_firmado, FK expediente"),
      (50,700,475,965,"ATENCION","PK num_atencion\nfecha, tipo, observaciones\nrequiere_certificacion\nFK num_expediente"),
      (520,700,945,965,"DETALLE_ATENCION_MEDIDA","PK/FK num_atencion\nPK/FK cod_medida\nfecha_inicio, fecha_vencimiento\nhoras, estado_medida"),
      (990,700,1415,965,"MEDIDA_BIENESTAR","PK cod_medida\nnombre, descripción\nduración estándar"),
      (1460,700,1850,965,"DOCUMENTO_MEDICO","PK num_documento\ninstitución, tipo, fecha, archivo\ndiagnóstico certificado, FK atención"),
    ]
    for x1,y1,x2,y2,title,detail in table_cards: card(d,(x1,y1,x2,y2),title,detail,fill="F5F8FB")
    arrow(d,(475,350),(520,350),"1:N")
    arrow(d,(945,350),(990,350),"1:N")
    arrow(d,(1415,420),(1460,420),"1:N")
    arrow(d,(1200,485),(300,700),"1:N")
    arrow(d,(475,820),(520,820),"1:N")
    arrow(d,(945,820),(990,820),"1:N")
    arrow(d,(1415,820),(1460,820),"1:N")
    d.text((950,1110),"La edad, los días activo y los días de vigencia se calculan; no se almacenan como columnas.",font=font(19,True),fill=f"#{MUTED}",anchor="mm")
    p = DIAGRAMS / "ilustracion-05-modelo-relacional.png"; im.save(p); out[5] = p

    # Navegación de las pantallas efectivamente implementadas.
    im, d = canvas("Ilustración 6 · Mapa de navegación", "Consulta, gestión CRUD de expedientes y flujo P3.0 de atención", 1900, 1200)
    nodes={"P-01\nBuscador":(70,350,370,500),"P-02\nHistorial":(520,350,820,500),"P-03\nNueva atención":(970,260,1280,410),"P-04\nCertificación":(1470,260,1780,410),"P-05\nDetalle atención":(970,690,1280,840),"P-06\nGestión expedientes":(520,760,820,910),"P-07\nCrear expediente":(70,760,370,910),"P-08\nEditar expediente":(70,980,370,1130)}
    for label,box in nodes.items(): card(d,box,label.replace("\n"," "),fill="EAF2FA",outline=NAVY)
    arrow(d,(370,425),(520,425),"Abrir expediente")
    arrow(d,(820,390),(970,335),"Nueva atención")
    arrow(d,(1280,335),(1470,335),"Guardar")
    arrow(d,(1600,410),(820,500),"Volver al historial")
    arrow(d,(1100,410),(1100,690),"Ver detalle")
    arrow(d,(970,765),(820,800),"Volver")
    arrow(d,(520,800),(370,835),"Nuevo")
    arrow(d,(220,500),(220,760),"Crear expediente")
    arrow(d,(220,910),(220,980),"Editar")
    arrow(d,(370,1050),(520,850),"Guardar cambios")
    arrow(d,(370,840),(520,840),"Guardar")
    p = DIAGRAMS / "ilustracion-06-mapa-navegacion.png"; im.save(p); out[6] = p
    return out


def paragraph_text(paragraph: Paragraph, value: str) -> None:
    runs = paragraph.runs
    if runs:
        runs[0].text = value
        for run in runs[1:]: run.text = ""
    else:
        paragraph.add_run(value)


def add_para_after(paragraph: Paragraph, text: str = "", style: str | None = None) -> Paragraph:
    node = OxmlElement("w:p")
    paragraph._p.addnext(node)
    new = Paragraph(node, paragraph._parent)
    new.style = style or paragraph.style
    if text: new.add_run(text)
    return new


def add_picture_after(paragraph: Paragraph, image: Path, width: float = 6.2) -> Paragraph:
    p = add_para_after(paragraph)
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_together = True
    p.add_run().add_picture(str(image), width=Inches(width))
    return p


def find_para(doc: Document, starts: str) -> Paragraph:
    for paragraph in doc.paragraphs:
        if paragraph.text.startswith(starts): return paragraph
    raise ValueError(f"No se encontró el párrafo: {starts}")


def write_cell(cell, text: str) -> None:
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    p = cell.paragraphs[0]
    if p.runs:
        p.runs[0].text = text
        for run in p.runs[1:]: run.text = ""
    else: p.add_run(text)
    for extra in cell.paragraphs[1:]:
        for run in extra.runs: run.text = ""


def set_row(table, index: int, values: list[str]) -> None:
    for cell, value in zip(table.rows[index].cells, values): write_cell(cell, value)


def append_row(table, values: list[str]) -> int:
    row = table.add_row()
    for cell, value in zip(row.cells, values): write_cell(cell, value)
    return len(table.rows) - 1


def add_use_case(doc: Document, anchor: Paragraph) -> None:
    cloned_table = deepcopy(doc.tables[3]._tbl)
    table = Table(cloned_table, anchor._parent)
    rows = [
      ("Campo", "Especificación"),
      ("Código y nombre", "CU-01 – Gestionar expediente de beneficiario (crear, consultar, editar y eliminar de forma controlada)"),
      ("Actor principal", "Trabajadora Social"),
      ("Requerimientos e historias", "RF-01, RF-07, RF-09, RF-10, RF-11 / HU-01, HU-09, HU-10, HU-11, HU-12"),
      ("Precondiciones", "La operadora accede a Gestión de expedientes. MySQL está disponible. Al crear, la cédula no debe estar registrada; al editar o eliminar, el expediente debe existir."),
      ("Flujo principal", "1. La operadora abre Gestión de expedientes. 2. Elige crear o selecciona un registro para editar. 3. Introduce los datos personales y de apertura; el número EXP-AAAA-NNN se asigna automáticamente. 4. El sistema valida cédula, correo, fechas, teléfonos, vía de ingreso y estado/motivo de cierre. 5. La operación se guarda en una transacción MySQL y la lista refleja el resultado. 6. Para eliminar, la operadora confirma la acción; solo se borra si no hay atenciones ni informes sociales."),
      ("Flujos alternos / excepciones", "4a. Cédula duplicada, datos inválidos o conflicto de integridad: se conserva el formulario y se informa el campo que debe corregirse. 4b. Expediente con atenciones o informes: se bloquea la eliminación con HTTP 409 y se conserva la trazabilidad. 4c. Cancelación de la confirmación: no se modifica la base de datos. 4d. Error de conexión: se informa y no se presenta la operación como guardada."),
      ("Postcondiciones", "Crear añade beneficiario, teléfonos y expediente en una única transacción; editar actualiza datos y teléfonos preservando los identificadores; eliminar remueve únicamente un expediente vacío y elimina el perfil asociado solo cuando no tiene otros expedientes."),
    ]
    for index, (label, value) in enumerate(rows):
        write_cell(table.rows[index].cells[0], label)
        write_cell(table.rows[index].cells[1], value)
    anchor._p.addnext(cloned_table)


def update_report(diagrams: dict[int, Path]) -> None:
    doc = Document(DOCX)

    # Scope, descriptions and current product behavior.
    replacements = {
      "El Sistema de Gestión y Seguimiento de las Políticas de Bienestar Integral Institucional (SGPBII) resuelve esta problemática centralizando digitalmente el expediente único del beneficiario, automatizando el seguimiento cronológico de atenciones y medidas, y facilitando la generación de certificaciones oficiales y reportes para reacreditación institucional.":
      "El Sistema de Gestión y Seguimiento de las Políticas de Bienestar Integral Institucional (SGPBII) centraliza la ficha del beneficiario y su expediente, permite aperturar y mantener registros, conserva la trazabilidad de atenciones y medidas, y facilita la generación de certificaciones oficiales y reportes para reacreditación institucional.",
      "La creación y cierre completo de expedientes nuevos (P1.0), la redacción de Informes Sociales (P2.0), el envío automatizado de notificaciones por correo (P4.0) y la exportación de reportes estadísticos de reacreditación (P5.0). Estos módulos quedan especificados a nivel de análisis y diseño conceptual/lógico para futuras fases de desarrollo institucional.":
      "El prototipo sí incluye el CRUD básico de expedientes de beneficiarios: apertura con número automático, consulta, edición de datos personales y del expediente, cambio de estado con motivo válido de cierre y eliminación únicamente cuando no existen atenciones ni informes sociales. No incluye la redacción de Informes Sociales (P2.0), el envío automatizado de notificaciones por correo (P4.0) ni la exportación de reportes estadísticos institucionales (P5.0); estas capacidades quedan para futuras fases.",
      "Se seleccionó el Módulo de Gestión de Atenciones, Medidas de Bienestar y Documentos Médicos (Proceso P3.0).":
      "El prototipo implementa el registro/consulta/mantenimiento controlado de expedientes (P1.0 básico) y el Módulo de Gestión de Atenciones, Medidas de Bienestar y Documentos Médicos (Proceso P3.0).",
      "El diseño conceptual modela el dominio mediante 6 entidades fuertes (BENEFICIARIO, EXPEDIENTE, INFORME_SOCIAL, ATENCION, MEDIDA_BIENESTAR, DOCUMENTO_MEDICO) y 5 relaciones estructurales:":
      "El diseño conceptual modela seis entidades fuertes (BENEFICIARIO, EXPEDIENTE, INFORME_SOCIAL, ATENCION, MEDIDA_BIENESTAR y DOCUMENTO_MEDICO) y cinco relaciones estructurales:",
      "Los diagramas mantienen balanceo formal con 14 flujos de datos externos equilibrados entre el Diagrama de Contexto y el Diagrama de Nivel 1, distribuidos en 5 procesos principales (P1.0 a P5.0) y 4 almacenes de datos normalizados (D1: Expedientes_Casos_Bienestar, D2: Informes_Sociales, D3: Atenciones_y_Certificados, D4: Documentos_Adjuntos_Medicos).":
      "El DFD de contexto resume el intercambio de información entre los actores externos y el SGPBII. El DFD de nivel 1 descompone los cinco procesos principales (P1.0 a P5.0) y cuatro almacenes: D1 Expedientes, D2 Informes Sociales, D3 Atenciones y Certificaciones y D4 Documentos Médicos.",
      "El mapa de navegación del Módulo P3.0 articula el flujo operativo de la Trabajadora Social para garantizar una experiencia lineal, controlada y sin pérdida de información:":
      "El mapa de navegación integra la gestión de expedientes y el flujo operativo del Módulo P3.0 para la Trabajadora Social:",
      "Flujo estructurado en 3 pasos (RNF-02): El formulario de atención (P-03) divide la interacción en tres fases sucesivas con indicador de avance visual: Paso 1 (Datos de la atención e intervención), Paso 2 (Asignación de medidas de bienestar institucionales) y Paso 3 (Adjunto opcional de documento médico con vista previa).":
      "Flujo estructurado: el formulario de atención (P-03) divide el registro en tres pasos con indicador de avance. La pantalla P-07 valida datos personales y de apertura; la pantalla P-08 permite actualizar el registro, estado y motivo de cierre.",
      "A continuación se indican los espacios para adjuntar las interfaces web desarrolladas:":
      "Las siguientes capturas se obtuvieron del prototipo local con Playwright en Chromium/Edge, viewport de escritorio y datos semilla o sintéticos. Las capturas CRUD usan exclusivamente datos sintéticos; no se conservan filas de prueba.",
      "Como trabajo futuro para fases posteriores del proyecto, se planifica implementar los módulos restantes del SGPBII: la recepción y apertura de casos (P1.0), la formalización del Informe Social (P2.0), el subsistema automatizado de alertas y notificaciones a 15 días (P4.0) y la exportación de métricas analíticas e informes consolidados de bienestar para los procesos de reacreditación institucional ante Recursos Humanos y la VAE (P5.0).":
      "Como trabajo futuro se planifica completar el ciclo institucional de Informes Sociales (P2.0), el subsistema automatizado de alertas y notificaciones de vencimiento (P4.0) y la exportación de métricas e informes consolidados para Recursos Humanos y VAE (P5.0). El CRUD de apertura y mantenimiento básico de expedientes P1.0 ya está incluido en este prototipo.",
    }
    for p in doc.paragraphs:
        if p.text in replacements: paragraph_text(p, replacements[p.text])

    # Flow map paragraphs.
    for p in doc.paragraphs:
        if p.text.startswith("P-01 Buscador de Expedientes"):
            paragraph_text(p, "P-01 Buscador → P-02 Historial → P-03 Nueva Atención → P-04 Certificación → P-02 Historial → P-05 Detalle de Atención → P-04 Certificación.")
        elif p.text.startswith('P-02 Historial Cronológico del Expediente → (clic en "Nueva Atención")'):
            paragraph_text(p, "P-01 Buscador → (Crear expediente) → P-07 Formulario de apertura → (Guardar) → P-06 Gestión de expedientes.")
        elif p.text.startswith("P-03 Formulario de Registro"):
            paragraph_text(p, "P-02 Historial → (Gestionar expedientes) → P-06 Gestión → P-08 Editar expediente o P-07 Crear expediente → (Guardar / cancelar) → P-06.")
        elif p.text.startswith("P-02 Historial Cronológico del Expediente → (clic en \"Ver Detalle\")"):
            paragraph_text(p, "P-02 Historial → (Nueva Atención) → P-03 Registro de atención de tres pasos → P-04 Constancia PDF → regreso a P-02.")

    # Find content controls by table and code.
    rf = doc.tables[0]
    rf_rows = {row.cells[0].text.strip(): idx for idx, row in enumerate(rf.rows[1:], 1)}
    if "RF-01" in rf_rows: write_cell(rf.rows[rf_rows["RF-01"]].cells[3], "Sí (apertura CRUD P1.0)")
    if "RF-09" in rf_rows: write_cell(rf.rows[rf_rows["RF-09"]].cells[3], "Sí (cambio de estado y motivo)")
    append_row(rf,["RF-10","Permitir actualizar los datos personales del beneficiario y los datos de apertura, vía y estado del expediente, conservando cédula y número de expediente.","Alta","Sí (P1.0)"])
    append_row(rf,["RF-11","Permitir eliminar un expediente solo cuando no tenga atenciones ni informes sociales; confirmar antes de eliminar y conservar el perfil si posee otros expedientes.","Alta","Sí (P1.0; bloqueo HTTP 409 con historial)"])

    hu = doc.tables[2]
    hu_rows = {row.cells[0].text.strip(): idx for idx, row in enumerate(hu.rows[1:], 1)}
    for hu_id in ("HU-01","HU-10"):
        if hu_id in hu_rows: write_cell(hu.rows[hu_rows[hu_id]].cells[4], "Sí (P-06–P-08)")
    append_row(hu,["HU-11","Como Trabajadora Social quiero actualizar los datos de un beneficiario y su expediente para mantener la información vigente sin romper el historial.","1. El código y la cédula permanecen asociados al registro. 2. Valida campos, teléfonos, fechas y cierre. 3. La lista refleja los cambios confirmados.","RF-10","Sí"])
    append_row(hu,["HU-12","Como Trabajadora Social quiero eliminar un expediente vacío mediante confirmación para corregir registros creados por error sin borrar una historia social.","1. Solicita confirmación. 2. Impide eliminar si existen atenciones o informes. 3. Si se elimina, la lista se actualiza y no quedan teléfonos huérfanos.","RF-11","Sí"])

    # Insertar el caso de uso CU-01 y completar datos de pantalla, pruebas y trazabilidad.
    heading_cu = find_para(doc, "2.5 Especificación Detallada de Casos de Uso")
    add_use_case(doc, heading_cu)

    screens = doc.tables[9]
    append_row(screens,["P-06","Gestión de expedientes","Listado administrativo, datos de beneficiario, apertura, estado, atenciones e informes; enlaces para editar y eliminación bloqueada cuando hay historial.","RF-01, RF-07, RF-09, RF-10, RF-11 / CU-01","BENEFICIARIO, TELEFONO_BENEFICIARIO, EXPEDIENTE, ATENCION, INFORME_SOCIAL","Consulta / CRUD"])
    append_row(screens,["P-07","Crear expediente de beneficiario","Captura cédula, nombres, población, correo, teléfonos, dirección, fecha de nacimiento, fecha de apertura, vía de ingreso y estado; el código se genera al guardar.","RF-01 / CU-01","BENEFICIARIO, TELEFONO_BENEFICIARIO, EXPEDIENTE","Formulario"])
    append_row(screens,["P-08","Editar expediente de beneficiario","Carga ficha existente; permite modificar datos personales y de expediente, incluyendo cierre con motivo; cédula y número se mantienen.","RF-09, RF-10 / CU-01","BENEFICIARIO, TELEFONO_BENEFICIARIO, EXPEDIENTE","Formulario"])

    tests = doc.tables[10]
    for idx in range(1,len(tests.rows)):
        code = tests.rows[idx].cells[0].text.strip()
        if code in {f"CP-{i:02}" for i in range(1,7)}:
            write_cell(tests.rows[idx].cells[4], "Aprobado en la ejecución E2E final; ver reporte Playwright.")
            write_cell(tests.rows[idx].cells[5], "Aprobado")
    append_row(tests,["CP-07","CRUD completo de expediente vacío","Datos sintéticos: cédula 8-8888-8688; alta, consulta, edición y eliminación; luego intento de borrar expediente con historial.","Se asigna EXP-AAAA-NNN; se editan datos; se elimina el registro vacío; la API responde 409 y conserva el expediente con historial.","Aprobado en E2E (crear, consultar, editar, borrar y protección 409).","Aprobado"])
    append_row(tests,["CP-08","Validación de alta incompleta","Enviar el formulario de creación sin completar campos requeridos.","No persiste el registro; muestra resumen accesible con errores asociados a campos.","Aprobado en E2E; formulario conserva datos y comunica errores.","Aprobado"])

    trace = doc.tables[11]
    append_row(trace,["RF-01","HU-01","CU-01","BENEFICIARIO, TELEFONO_BENEFICIARIO, EXPEDIENTE","P-07 Crear expediente, P-06 Gestión","CP-07","Implementado"])
    append_row(trace,["RF-09","HU-10","CU-01","EXPEDIENTE","P-08 Editar expediente","CP-07","Implementado"])
    append_row(trace,["RF-10","HU-11","CU-01","BENEFICIARIO, TELEFONO_BENEFICIARIO, EXPEDIENTE","P-08 Editar expediente","CP-07","Implementado"])
    append_row(trace,["RF-11","HU-12","CU-01","EXPEDIENTE, BENEFICIARIO, TELEFONO_BENEFICIARIO","P-06 Gestión","CP-07","Implementado; elimina solo sin historial"])

    # Pantallas navegables, calidad de validación, resultados y anexos.
    for p in doc.paragraphs:
        if p.text == "Sección 5: Plan de pruebas":
            add_para_after(p,"La ejecución automatizada se realizó con Playwright en un navegador de escritorio, un trabajador secuencial y la base MySQL local. Se verificaron flujos principales, reglas de negocio, accesibilidad básica, ausencia de resultados, seguridad de archivos y persistencia transaccional.")
            break
    for p in doc.paragraphs:
        if p.text == "Sección 6: Matriz de trazabilidad":
            add_para_after(p,"La matriz relaciona requerimientos funcionales con historias de usuario, casos de uso, tablas, pantallas y casos de prueba. El CRUD P1.0 queda trazado desde RF-01/RF-09/RF-10/RF-11 hasta P-06–P-08 y CP-07.")
            break

    # Replace every explicitly reserved diagram placeholder with a caption and image.
    figure_map = {
      "[ESPACIO PARA INSERTAR IMAGEN: Ilustración 1": (1,"Ilustración 1. Diagrama de Flujo de Datos Nivel 0 (contexto) del SGPBII."),
      "[ESPACIO PARA INSERTAR IMAGEN: Ilustración 2": (2,"Ilustración 2. Diagrama de Flujo de Datos Nivel 1 del SGPBII."),
      "[ESPACIO PARA INSERTAR IMAGEN: Ilustración 3": (3,"Ilustración 3. Diagrama de Casos de Uso del SGPBII."),
      "[ESPACIO PARA INSERTAR IMAGEN: Ilustración 4": (4,"Ilustración 4. Diagrama Entidad–Relación en notación Chen."),
      "[ESPACIO PARA INSERTAR IMAGEN: Ilustración 5": (5,"Ilustración 5. Modelo Relacional Lógico y Diagrama Físico MySQL."),
      "[ESPACIO PARA INSERTAR IMAGEN: Ilustración 6": (6,"Ilustración 6. Mapa de Navegación del prototipo."),
    }
    for p in list(doc.paragraphs):
        for prefix, (number, caption) in figure_map.items():
            if p.text.startswith(prefix):
                paragraph_text(p, caption)
                add_picture_after(p, diagrams[number])
                break

    # Add real Playwright captures under each interface caption.
    screenshot_specs = [
      ("Captura P-01:", "pantalla-p01-buscador.png", "Captura P-01. Buscador y acceso a la gestión de expedientes."),
      ("Captura P-02:", "pantalla-p02-historial.png", "Captura P-02. Historial cronológico del expediente."),
      ("Captura P-03:", "pantalla-p03-nueva-atencion.png", "Captura P-03. Registro de atención de tres pasos."),
      ("Captura P-04:", "pantalla-p04-certificacion.png", "Captura P-04. Certificación de atención lista para imprimir."),
      ("Captura P-05:", "pantalla-p05-detalle-atencion.png", "Captura P-05. Detalle de atención y respaldo médico."),
    ]
    screenshot_anchors: dict[str, Paragraph] = {}
    for prefix, filename, caption in screenshot_specs:
        p = find_para(doc, prefix)
        paragraph_text(p, caption)
        img = EVIDENCE / filename
        if img.exists(): screenshot_anchors[prefix] = add_picture_after(p, img)
    p05 = find_para(doc,"Captura P-05.")
    crud_captures = [
      ("P-06. Gestión de expedientes, listado y acciones de mantenimiento.","crud-02-consultar.png"),
      ("P-07. Alta de expediente de beneficiario con código automático.","crud-01-crear.png"),
      ("P-08. Edición del expediente conservando identificadores.","crud-03-editar.png"),
      ("P-06. Confirmación de eliminación del expediente vacío.","crud-04-confirmar-eliminacion.png"),
    ]
    anchor = screenshot_anchors.get("Captura P-05:", p05)
    # Put CRUD evidence as a distinct, ordered block after the original P-05 image.
    for caption, filename in crud_captures:
        para = add_para_after(anchor,caption,style="Normal")
        para.paragraph_format.keep_with_next = True
        image = EVIDENCE / filename
        if image.exists(): anchor = add_picture_after(para,image)
        else: anchor = para

    # Update appendix links and final status without claiming a public deployment.
    for p in doc.paragraphs:
        if p.text.startswith("Prototipo web funcional"):
            paragraph_text(p,"Prototipo web funcional local: http://localhost:3000 (la URL localhost solo está disponible en el equipo donde se ejecuta el servidor).")
        elif p.text.startswith("Script SQL de base de datos"):
            paragraph_text(p,"Script MySQL con esquema y datos semilla: incluido en la carpeta sql/sgpbii_schema_seed.sql del proyecto.")

    doc.save(DOCX)
    print(f"Documento actualizado: {DOCX}")
    print(f"Tablas: {len(doc.tables)}; párrafos: {len(doc.paragraphs)}; imágenes incorporadas: {len(doc.inline_shapes)}")


if __name__ == "__main__":
    update_report(create_diagrams())
