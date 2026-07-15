import React from "react";

const TOKEN_RE =
  /(https?:\/\/[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

// Quebra um trecho de texto puro destacando o termo buscado.
function highlight(text: string, query: string, keyBase: string): React.ReactNode {
  if (!query) return text;
  const q = query.toLowerCase();
  const out: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  const lower = text.toLowerCase();
  while (i < text.length) {
    const at = lower.indexOf(q, i);
    if (at === -1) {
      out.push(text.slice(i));
      break;
    }
    if (at > i) out.push(text.slice(i, at));
    out.push(
      <mark key={`${keyBase}-h${k++}`}>{text.slice(at, at + q.length)}</mark>
    );
    i = at + q.length;
  }
  return out;
}

// Renderiza o corpo do post: links/e-mails clicáveis + destaque da busca.
export function renderText(text: string, query: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) {
    if (m.index > last)
      nodes.push(highlight(text.slice(last, m.index), query, `t${k++}`));
    const tok = m[0];
    const isEmail = tok.includes("@") && !tok.startsWith("http");
    nodes.push(
      <a
        key={`a${k++}`}
        href={isEmail ? `mailto:${tok}` : tok}
        target={isEmail ? undefined : "_blank"}
        rel="noopener noreferrer"
      >
        {tok}
      </a>
    );
    last = m.index + tok.length;
  }
  if (last < text.length)
    nodes.push(highlight(text.slice(last), query, `t${k++}`));
  return nodes;
}

export interface ApplyTargets {
  emails: string[];
  links: string[];
  commentCode: string | null;
}

// Detecta "como aplicar": e-mails, links externos, e "comente X".
export function extractTargets(text: string): ApplyTargets {
  const emails = Array.from(
    new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [])
  );
  const links = Array.from(
    new Set(text.match(/https?:\/\/[^\s]+/g) ?? [])
  ).filter((l) => !/linkedin\.com\/search/.test(l));
  const cm = text.match(/comment(?:e|ing)?\s+"?([A-Z][A-Z0-9]{1,14})"?/);
  return { emails, links, commentCode: cm ? cm[1] : null };
}

export function relTime(ts: number): string {
  if (!ts) return "";
  const d = (Date.now() - ts) / 1000;
  if (d < 3600) return `${Math.max(1, Math.floor(d / 60))}m atrás`;
  if (d < 86400) return `${Math.floor(d / 3600)}h atrás`;
  return `${Math.floor(d / 86400)}d atrás`;
}
