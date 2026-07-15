import React, { useEffect, useRef, useState } from "react";
import type { Post, StatusEntry, StatusValue } from "../types";
import { extractTargets, relTime, renderText } from "../lib";

interface Props {
  post: Post;
  entry: StatusEntry | undefined;
  query: string;
  onStatus: (value: StatusValue) => void;
  onNotes: (notes: string) => void;
}

export function PostCard({ post, entry, query, onStatus, onNotes }: Props) {
  const status = entry?.status;
  const targets = extractTargets(post.text);
  const [showNotes, setShowNotes] = useState(!!entry?.notes);
  const [draft, setDraft] = useState(entry?.notes ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setDraft(entry?.notes ?? "");
  }, [entry?.notes]);

  function editNotes(v: string) {
    setDraft(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onNotes(v), 500);
  }

  return (
    <article className={`card${status === "applied" ? " is-applied" : ""}`}>
      <header className="card-top">
        <div className="author">
          {post.url ? (
            <a href={post.url} target="_blank" rel="noopener noreferrer">
              {post.author ?? "?"}
            </a>
          ) : (
            (post.author ?? "?")
          )}
          {post.isNew && <span className="badge new">NOVO</span>}
          {status && <span className={`badge st-${status}`}>{stLabel(status)}</span>}
        </div>
        <time className="when">{relTime(post.firstSeen)}</time>
      </header>

      <div className="text">{renderText(post.text, query)}</div>

      {(targets.emails.length || targets.links.length || targets.commentCode) && (
        <div className="targets">
          {targets.commentCode && (
            <span className="chip ghost">comente “{targets.commentCode}”</span>
          )}
          {targets.emails.map((e) => (
            <a key={e} className="chip" href={`mailto:${e}`}>
              ✉ {e}
            </a>
          ))}
          {targets.links.map((l) => (
            <a
              key={l}
              className="chip"
              href={l}
              target="_blank"
              rel="noopener noreferrer"
            >
              ↗ candidatar-se
            </a>
          ))}
        </div>
      )}

      <div className="actions">
        <button
          className={status === "interested" ? "on-int" : ""}
          onClick={() => onStatus("interested")}
        >
          ★ Interessante
        </button>
        <button
          className={status === "applied" ? "on-app" : ""}
          onClick={() => onStatus("applied")}
        >
          ✓ Apliquei
        </button>
        <button
          className={status === "hidden" ? "on-hide" : ""}
          onClick={() => onStatus("hidden")}
        >
          ✕ Ocultar
        </button>
        <button className="ghost" onClick={() => setShowNotes((s) => !s)}>
          {entry?.notes ? "✎ Nota" : "+ Nota"}
        </button>
      </div>

      {showNotes && (
        <textarea
          className="notes"
          placeholder="Anotações (salvas automaticamente)…"
          value={draft}
          onChange={(e) => editNotes(e.target.value)}
        />
      )}
    </article>
  );
}

function stLabel(s: StatusValue): string {
  return s === "applied" ? "aplicado" : s === "interested" ? "interessante" : "oculto";
}
