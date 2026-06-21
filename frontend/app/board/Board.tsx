'use client';

import { DragEvent, useState } from 'react';
import { BOARD_COLUMNS, Issue, IssueStatus } from '@/lib/api';
import { groupByColumn, positionForDrop } from '@/lib/board';

const PRIORITY_COLOR: Record<Issue['priority'], string> = {
  low: '#7f8c8d',
  medium: '#2980b9',
  high: '#e67e22',
  urgent: '#e74c3c',
};

/**
 * The Kanban board (SRS: FR-CORE-4). Purely presentational: it renders the four
 * workflow columns from the issues it's handed and reports drags up via onMove —
 * data loading and realtime live in the page. Drag-and-drop is native HTML5 (no
 * extra library), and the new position is the midpoint between neighbours so a
 * move rewrites a single card.
 */
export function Board({
  issues,
  onMove,
  onCardClick,
}: {
  issues: Issue[];
  onMove: (issueId: string, status: IssueStatus, position: number) => void;
  onCardClick?: (issue: Issue) => void;
}) {
  const groups = groupByColumn(issues);
  const [dragId, setDragId] = useState<string | null>(null);

  const drop = (status: IssueStatus, index: number) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const id = e.dataTransfer.getData('text/issue-id') || dragId;
    if (!id) return;
    const position = positionForDrop(groups[status], index);
    onMove(id, status, position);
    setDragId(null);
  };

  return (
    <div className="board" data-testid="board">
      {BOARD_COLUMNS.map(({ status, label }) => (
        <section
          key={status}
          className="board-col"
          data-testid={`col-${status}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={drop(status, groups[status].length)}
        >
          <header className="board-col-head">
            {label} <span className="board-count">{groups[status].length}</span>
          </header>

          {groups[status].map((issue, i) => (
            <article
              key={issue.id}
              className="board-card"
              draggable
              data-testid={`card-${issue.id}`}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/issue-id', issue.id);
                setDragId(issue.id);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={drop(status, i)}
              onClick={() => onCardClick?.(issue)}
            >
              <div className="board-card-title">{issue.title}</div>
              <div className="board-card-meta">
                <span
                  className="pill"
                  style={{ background: PRIORITY_COLOR[issue.priority] }}
                >
                  {issue.priority}
                </span>
                {issue.labels?.map((l) => (
                  <span
                    key={l.id}
                    className="pill"
                    style={{ background: l.label.color }}
                  >
                    {l.label.name}
                  </span>
                ))}
              </div>
            </article>
          ))}

          {groups[status].length === 0 && (
            <p className="board-empty">Drop cards here</p>
          )}
        </section>
      ))}
    </div>
  );
}
