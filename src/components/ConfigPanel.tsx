import React, { useState } from "react";
import type { Config } from "../types";

interface Props {
  config: Config;
  onSave: (c: Config) => Promise<void> | void;
  onClose: () => void;
}

export function ConfigPanel({ config, onSave, onClose }: Props) {
  const [query, setQuery] = useState(config.query);
  const [datePosted, setDatePosted] = useState<Config["datePosted"]>(
    config.datePosted
  );
  const [maxPosts, setMaxPosts] = useState(String(config.maxPosts));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await onSave({
        query: query.trim(),
        datePosted,
        maxPosts: Math.max(1, parseInt(maxPosts, 10) || config.maxPosts),
        headless: config.headless,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="cfg-overlay" onClick={onClose}>
      <div className="cfg-panel" onClick={(e) => e.stopPropagation()}>
        <div className="cfg-head">
          <strong>Configuração da busca</strong>
          <button className="ghost" onClick={onClose}>
            ✕
          </button>
        </div>

        <label className="cfg-field">
          <span>Query (aspas + / - são enviados como estão)</span>
          <textarea
            rows={3}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='"engineer" + "remote" + "latam" - "anywhere in us"'
          />
        </label>

        <div className="cfg-row">
          <label className="cfg-field">
            <span>Período</span>
            <select
              value={datePosted}
              onChange={(e) =>
                setDatePosted(e.target.value as Config["datePosted"])
              }
            >
              <option value="past-24h">Últimas 24h</option>
              <option value="past-week">Última semana</option>
              <option value="past-month">Último mês</option>
              <option value="">Sem filtro</option>
            </select>
          </label>

          <label className="cfg-field">
            <span>Máx. de posts</span>
            <input
              type="number"
              min={1}
              value={maxPosts}
              onChange={(e) => setMaxPosts(e.target.value)}
            />
          </label>
        </div>

        <div className="cfg-actions">
          <button className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="run" onClick={save} disabled={saving}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </div>
        <p className="cfg-hint">
          Salvo em <code>config.json</code>. O próximo “Rodar scraper” usa estes
          valores.
        </p>
      </div>
    </div>
  );
}
