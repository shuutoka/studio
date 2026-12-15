import { strToU8, zipSync } from "fflate";

import {
  stripHtml, type FooterType, type PageFormat, type StudioPage, type StudioProject, type StudioVolume,
} from "@/lib/studio";
import { formatFooterText } from "@/lib/writing-footer";

type ManuscriptPage = {
  page: StudioPage;
  format: PageFormat;
  pageNumber: number;
};

type Manuscript = {
  projectName: string;
  volume: StudioVolume;
  pages: ManuscriptPage[];
  footerType: FooterType;
  footerText: string;
  footerFormat: StudioVolume["footerFormat"];
};

type EmbeddedImage = {
  src: string;
  bytes: Uint8Array;
  extension: "png" | "jpg" | "gif" | "webp";
  mimeType: string;
  name: string;
  relationshipId: string;
  index: number;
};

const PAGE_DIMENSIONS_MM: Record<PageFormat, { width: number; height: number }> = {
  free: { width: 210, height: 297 },
  a4: { width: 210, height: 297 },
  a5: { width: 148, height: 210 },
  pocket: { width: 110, height: 178 },
  novel: { width: 140, height: 216 },
  large: { width: 170, height: 240 },
};

const allowedExportElements = new Set([
  "A", "B", "BLOCKQUOTE", "BR", "DIV", "EM", "FONT", "H1", "H2", "H3", "H4",
  "HR", "I", "IMG", "LI", "OL", "P", "PRE", "S", "SPAN", "STRIKE", "STRONG",
  "SUB", "SUP", "U", "UL",
]);

const blockElements = new Set(["BLOCKQUOTE", "DIV", "H1", "H2", "H3", "H4", "LI", "OL", "P", "PRE", "UL"]);

/**
 * Migration bridge for Writing 2.0. Legacy HTML pages are converted once into
 * a real DOCX, then SuperDoc becomes the canonical editor for the volume.
 */
export function createProjectWritingDocx(project: StudioProject, volumeId: string) {
  const manuscript = createManuscript(project, volumeId);
  return buildDocx(manuscript);
}

function createManuscript(project: StudioProject, volumeId: string): Manuscript {
  const volume = project.volumes.find((candidate) => candidate.id === volumeId);
  if (!volume) throw new Error("Le manuscrit sélectionné est introuvable.");
  const pages: ManuscriptPage[] = [];
  let pageNumber = 0;

  volume.chapters.forEach((chapter) => {
    chapter.pages.forEach((page) => {
      if (!page.ignoreProjectFooter) pageNumber += 1;
      pages.push({
        page,
        format: page.formatOverride ?? project.defaultPageFormat,
        pageNumber,
      });
    });
  });

  return {
    projectName: project.name,
    volume,
    pages,
    footerType: volume.footerType ?? project.footerType,
    footerText: volume.footerText ?? project.footerText,
    footerFormat: volume.footerFormat,
  };
}

function collectEmbeddedImages(manuscript: Manuscript) {
  const images: EmbeddedImage[] = [];
  const seen = new Set<string>();
  manuscript.pages.forEach((item) => {
    const body = parseRichHtml(item.page.content);
    body?.querySelectorAll("img").forEach((element) => {
      const src = element.getAttribute("src") ?? "";
      if (!src || seen.has(src)) return;
      const match = src.match(/^data:image\/(png|jpe?g|gif|webp);base64,([\s\S]+)$/i);
      if (!match) return;
      const rawExtension = match[1].toLowerCase();
      const extension = rawExtension === "jpeg" ? "jpg" : rawExtension as EmbeddedImage["extension"];
      const binary = window.atob(match[2].replace(/\s/g, ""));
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const index = images.length + 1;
      images.push({
        src,
        bytes,
        extension,
        mimeType: `image/${extension === "jpg" ? "jpeg" : extension}`,
        name: `image${index}.${extension}`,
        relationshipId: `rIdImage${index}`,
        index,
      });
      seen.add(src);
    });
  });
  return images;
}

function buildDocx(manuscript: Manuscript) {
  const embeddedImages = collectEmbeddedImages(manuscript);
  const imagesBySource = new Map(embeddedImages.map((image) => [image.src, image]));
  const pageXml = manuscript.pages.map((item, index) => {
    const parts = [];
    parts.push(...htmlToDocxParagraphs(item.page.content, imagesBySource));
    if (index < manuscript.pages.length - 1) parts.push(docxSectionBreak(item.format, `rIdFooter${index + 1}`));
    return parts.join("");
  }).join("");
  const finalSection = docxSectionProperties(manuscript.pages.at(-1)?.format ?? "a4", false, `rIdFooter${manuscript.pages.length}`);
  const imageContentTypes = [...new Map(embeddedImages.map((image) => [image.extension, image.mimeType])).entries()]
    .map(([extension, mimeType]) => `<Default Extension="${extension}" ContentType="${mimeType}"/>`).join("");
  const documentRelationships = [
    ...embeddedImages.map((image) => `<Relationship Id="${image.relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${image.name}"/>`),
    ...manuscript.pages.map((_, index) => `<Relationship Id="rIdFooter${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer${index + 1}.xml"/>`),
  ].join("");
  const footerContentTypes = manuscript.pages.map((_, index) => `<Override PartName="/word/footer${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`).join("");
  const archiveFiles: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imageContentTypes}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${footerContentTypes}</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    "word/_rels/document.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${documentRelationships}</Relationships>`),
    "word/document.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${pageXml}${finalSection}</w:body></w:document>`),
    "word/styles.xml": strToU8(docxStylesXml()),
  };
  embeddedImages.forEach((image) => { archiveFiles[`word/media/${image.name}`] = image.bytes; });
  manuscript.pages.forEach((item, index) => {
    const footer = pageFooter(manuscript, item.page, item.pageNumber);
    archiveFiles[`word/footer${index + 1}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${footer ? docxTextRun(footer, { color: "666666", size: 18 }) : ""}</w:p></w:ftr>`);
  });
  const archive = zipSync(archiveFiles, { level: 6 });
  return blobFromBytes(archive, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}

type DocxRunStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  font?: string;
  size?: number;
  shading?: string;
  verticalAlign?: "subscript" | "superscript";
};

function htmlToDocxParagraphs(html: string, images: Map<string, EmbeddedImage>) {
  const body = parseRichHtml(html);
  if (!body) return [docxParagraph([documentTextNode(stripHtml(html))])];
  return docxContainerParagraphs(body, images);
}

function docxContainerParagraphs(container: ParentNode, images: Map<string, EmbeddedImage>): string[] {
  const paragraphs: string[] = [];
  let inlineNodes: Node[] = [];
  const flushInline = () => {
    if (!inlineNodes.length) return;
    paragraphs.push(docxParagraph(inlineNodes, {}, "120", undefined, "", 0, images));
    inlineNodes = [];
  };

  container.childNodes.forEach((node) => {
    if (!(node instanceof Element) || !blockElements.has(node.tagName)) {
      inlineNodes.push(node);
      return;
    }
    flushInline();
    if (node.tagName === "UL" || node.tagName === "OL") {
      [...node.children].filter((child) => child.tagName === "LI").forEach((item, index) => {
        paragraphs.push(docxParagraph([...item.childNodes], {}, "120", undefined, node.tagName === "OL" ? `${index + 1}. ` : "• ", 0, images));
      });
    } else if (node.tagName === "DIV" && [...node.children].some((child) => blockElements.has(child.tagName))) {
      paragraphs.push(...docxContainerParagraphs(node, images));
    } else {
      const headingSize = node.tagName === "H1" ? 32 : node.tagName === "H2" ? 28 : node.tagName === "H3" ? 24 : node.tagName === "H4" ? 22 : undefined;
      const paragraphStyle = node.tagName === "H1" ? "Heading1" : node.tagName === "H2" ? "Heading2" : node.tagName === "H3" ? "Heading3" : node.tagName === "H4" ? "Heading4" : undefined;
      const element = node as HTMLElement;
      const alignment = docxAlignment(element.style.textAlign);
      const indent = node.tagName === "BLOCKQUOTE" ? 360 : cssIndentTwips(element.style.marginLeft || element.style.paddingLeft);
      paragraphs.push(docxParagraph([...node.childNodes], { bold: Boolean(headingSize), size: headingSize }, "120", alignment, "", indent, images, paragraphStyle));
    }
  });
  flushInline();
  return paragraphs.length ? paragraphs : [docxParagraph([documentTextNode("")])];
}

function docxParagraph(
  nodes: Node[],
  baseStyle: DocxRunStyle = {},
  spacingAfter = "120",
  alignment?: "left" | "center" | "right" | "both",
  prefix = "",
  indent = 0,
  images = new Map<string, EmbeddedImage>(),
  paragraphStyle?: string,
) {
  const paragraphProperties = `<w:pPr>${paragraphStyle ? `<w:pStyle w:val="${paragraphStyle}"/>` : ""}<w:spacing w:after="${spacingAfter}"/>${alignment ? `<w:jc w:val="${alignment}"/>` : ""}${indent ? `<w:ind w:left="${indent}"/>` : ""}</w:pPr>`;
  const prefixRun = prefix ? docxTextRun(prefix, baseStyle) : "";
  return `<w:p>${paragraphProperties}${prefixRun}${nodes.map((node) => docxRuns(node, baseStyle, images)).join("")}</w:p>`;
}

function docxRuns(node: Node, inherited: DocxRunStyle, images: Map<string, EmbeddedImage>): string {
  if (node.nodeType === Node.TEXT_NODE) return docxTextRun(node.textContent ?? "", inherited);
  if (!(node instanceof HTMLElement)) return "";
  if (node.tagName === "BR") return `<w:r><w:br/></w:r>`;
  if (node.tagName === "HR") return docxTextRun("────────", { ...inherited, color: "999999" });
  if (node.tagName === "IMG") {
    const image = images.get(node.getAttribute("src") ?? "");
    return image ? docxImageRun(image, node.getAttribute("alt") ?? image.name) : "";
  }
  const style = docxElementStyle(node, inherited);
  return [...node.childNodes].map((child) => docxRuns(child, style, images)).join("");
}

function docxImageRun(image: EmbeddedImage, alt: string) {
  const width = 4_572_000;
  const height = 3_048_000;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${width}" cy="${height}"/><wp:docPr id="${image.index}" name="${escapeXml(image.name)}" descr="${escapeXml(alt)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="${escapeXml(image.name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${image.relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function docxElementStyle(element: HTMLElement, inherited: DocxRunStyle): DocxRunStyle {
  const style = { ...inherited };
  if (["B", "STRONG"].includes(element.tagName) || element.style.fontWeight === "bold" || Number(element.style.fontWeight) >= 600) style.bold = true;
  if (["I", "EM"].includes(element.tagName) || element.style.fontStyle === "italic") style.italic = true;
  if (element.tagName === "U" || element.style.textDecoration.includes("underline")) style.underline = true;
  if (["S", "STRIKE"].includes(element.tagName) || element.style.textDecoration.includes("line-through")) style.strike = true;
  if (element.tagName === "SUB") style.verticalAlign = "subscript";
  if (element.tagName === "SUP") style.verticalAlign = "superscript";
  const color = normalizeExportColor(element.getAttribute("color") ?? element.style.color);
  if (color) style.color = color;
  const shading = normalizeExportColor(element.style.backgroundColor);
  if (shading) style.shading = shading;
  const font = element.getAttribute("face") ?? element.style.fontFamily;
  if (font) style.font = font.replace(/["']/g, "").split(",")[0].trim();
  const size = htmlFontSize(element.getAttribute("size"), element.style.fontSize);
  if (size) style.size = size;
  return style;
}

function docxTextRun(text: string, style: DocxRunStyle) {
  if (!text) return "";
  const properties = [
    style.bold ? "<w:b/>" : "",
    style.italic ? "<w:i/>" : "",
    style.underline ? '<w:u w:val="single"/>' : "",
    style.strike ? "<w:strike/>" : "",
    style.color ? `<w:color w:val="${style.color}"/>` : "",
    style.font ? `<w:rFonts w:ascii="${escapeXml(style.font)}" w:hAnsi="${escapeXml(style.font)}"/>` : "",
    style.size ? `<w:sz w:val="${style.size}"/><w:szCs w:val="${style.size}"/>` : "",
    style.shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${style.shading}"/>` : "",
    style.verticalAlign ? `<w:vertAlign w:val="${style.verticalAlign}"/>` : "",
  ].join("");
  return `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(cleanXmlText(text))}</w:t></w:r>`;
}

function parseRichHtml(html: string) {
  if (typeof DOMParser === "undefined") return null;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  [...parsed.body.querySelectorAll("*")].forEach((element) => {
    if (!allowedExportElements.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }
    [...element.attributes].forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      if (!["href", "style", "color", "size", "face", "src", "alt", "title"].includes(name) || name.startsWith("on")) element.removeAttribute(attribute.name);
    });
    if (element instanceof HTMLAnchorElement) {
      const href = element.getAttribute("href") ?? "";
      if (!/^(https?:|mailto:|#)/i.test(href)) element.removeAttribute("href");
    }
    if (element instanceof HTMLImageElement && !/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(element.src)) element.remove();
  });
  return parsed.body;
}

function pageFooter(manuscript: Manuscript, page: StudioPage, pageNumber: number) {
  if (page.ignoreProjectFooter) return "";
  const totalPages = manuscript.pages.filter((item) => !item.page.ignoreProjectFooter).length;
  return formatFooterText(
    manuscript.footerType,
    manuscript.footerFormat,
    manuscript.footerText,
    pageNumber,
    totalPages,
  );
}

function htmlFontSize(htmlSize: string | null, cssSize: string) {
  const htmlSizes: Record<string, number> = { "1": 18, "2": 20, "3": 24, "4": 28, "5": 36, "6": 48, "7": 64 };
  if (htmlSize && htmlSizes[htmlSize]) return htmlSizes[htmlSize];
  const value = Number.parseFloat(cssSize);
  if (!Number.isFinite(value)) return undefined;
  if (cssSize.endsWith("pt")) return Math.round(value * 2);
  if (cssSize.endsWith("px")) return Math.round(value * 1.5);
  return undefined;
}

function normalizeExportColor(value: string) {
  if (!value) return "";
  const hex = value.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) return hex.toUpperCase();
  const rgb = value.match(/^rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/i);
  if (!rgb) return "";
  return rgb.slice(1, 4).map((channel) => Math.min(255, Number(channel)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function docxStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Titre"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:before="240" w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Sous-titre"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr><w:rPr><w:i/><w:color w:val="666666"/><w:sz w:val="28"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="Titre 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="Titre 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/><w:spacing w:before="200" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="Titre 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/><w:spacing w:before="160" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="Titre 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/></w:rPr></w:style></w:styles>`;
}

function docxPageSize(format: PageFormat) {
  const dimensions = PAGE_DIMENSIONS_MM[format];
  return {
    width: Math.round(dimensions.width / 25.4 * 1440),
    height: Math.round(dimensions.height / 25.4 * 1440),
  };
}

function docxAlignment(value: string): "left" | "center" | "right" | "both" | undefined {
  if (value === "left" || value === "center" || value === "right") return value;
  if (value === "justify") return "both";
  return undefined;
}

function cssIndentTwips(value: string) {
  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (value.endsWith("px")) return Math.round(amount * 15);
  if (value.endsWith("pt")) return Math.round(amount * 20);
  if (value.endsWith("em")) return Math.round(amount * 240);
  return 0;
}

function docxSectionProperties(format: PageFormat, nextPage = false, footerRelationshipId?: string) {
  const pageSize = docxPageSize(format);
  return `<w:sectPr>${nextPage ? '<w:type w:val="nextPage"/>' : ""}${footerRelationshipId ? `<w:footerReference w:type="default" r:id="${footerRelationshipId}"/>` : ""}<w:pgSz w:w="${pageSize.width}" w:h="${pageSize.height}"/><w:pgMar w:top="1021" w:right="1021" w:bottom="1021" w:left="1021" w:footer="454"/></w:sectPr>`;
}

function docxSectionBreak(format: PageFormat, footerRelationshipId?: string) {
  return `<w:p><w:pPr>${docxSectionProperties(format, true, footerRelationshipId)}</w:pPr></w:p>`;
}

function documentTextNode(value: string) {
  return document.createTextNode(value);
}

function cleanXmlText(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function blobFromBytes(bytes: Uint8Array, type: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type });
}
