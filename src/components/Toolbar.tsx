import React from "react";
import type { Config, FilterKey, SortKey } from "../types";

const TABS: [FilterKey, string][] = [
  ["all", "Todos"],
  ["new", "Novos"],
  ["unreviewed", "Não vistos"],
  ["interested", "Interessantes"],
  ["applied", "Aplicados"],
  ["hidden", "Ocultos"],
];

interface Props {
  counts: Record<FilterKey, number>;
  filter: FilterKey;
  onFilter: (f: FilterKey) => void;
  sort: SortKey;
  onSort: (s: SortKey) => void;
  search: string;
  onSearch: (v: string) => void;
  onRefresh: () => void;
  onRun: () => void;
  onConfig: () => void;
  onClear: () => void;
  dateRange: Config["datePosted"];
  onRange: (dp: Config["datePosted"]) => void;
  scraping: boolean;
  updatedAt: number | null;
}

export function Toolbar({
  counts,
  filter,
  onFilter,
  sort,
  onSort,
  search,
  onSearch,
  onRefresh,
  onRun,
  onConfig,
  onClear,
  dateRange,
  onRange,
  scraping,
  updatedAt,
}: Props) {
  return (
    <div className="toolbar">
      <div className="row">
        <input
          className="search"
          placeholder="Filtrar por texto ou autor (ex: golang, senior, node)…"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
        <select value={sort} onChange={(e) => onSort(e.target.value as SortKey)}>
          <option value="newest">Mais recentes</option>
          <option value="oldest">Mais antigos</option>
          <option value="author">Autor (A–Z)</option>
        </select>
        <select
          className="range"
          title="Período do scrape (afeta a PRÓXIMA raspagem)"
          value={dateRange}
          onChange={(e) => onRange(e.target.value as Config["datePosted"])}
        >
          <option value="past-24h">Scrape: 24h</option>
          <option value="past-week">Scrape: semana</option>
          <option value="past-month">Scrape: mês</option>
          <option value="">Scrape: sem filtro</option>
        </select>
        <button className="ghost" onClick={onRefresh} title="Recarregar do disco">
          ⟳ Atualizar
        </button>
        <button className="ghost" onClick={onConfig} title="Configuração">
          ⚙
        </button>
        <button className="run" onClick={onRun} disabled={scraping}>
          {scraping ? "⏳ Raspando…" : "▶ Rodar scraper"}
        </button>
        <button className="danger" onClick={onClear} title="Apagar todos os posts raspados">
          🗑 Limpar
        </button>
      </div>
      <div className="tabs">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            className={filter === k ? "active" : ""}
            onClick={() => onFilter(k)}
          >
            {label}
            <span className="n">{counts[k]}</span>
          </button>
        ))}
      </div>
      {updatedAt && (
        <div className="stamp">
          Atualizado {new Date(updatedAt).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}
