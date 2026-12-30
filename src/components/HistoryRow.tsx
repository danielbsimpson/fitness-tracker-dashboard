import { useState, type ReactNode } from 'react';

interface HistoryRowProps {
  title: string;
  info: string;
  group?: string;
  className?: string;
  onOpen?: () => void;
  children: ReactNode;
}

export function HistoryRow({
  title,
  info,
  group,
  className = '',
  onOpen,
  children,
}: HistoryRowProps) {
  const [expanded, setExpanded] = useState(false);
  const caption = (
    <>
      <strong className="block text-base text-[var(--alpine-text)]">{title}</strong>
      <span className="text-[var(--alpine-muted)]">{info}</span>
    </>
  );
  return (
    <tr className={'hover:bg-[var(--alpine-tint)]/25 ' + className} data-expanded={expanded}>
      <td className="history-heading">
        {group && <h3 className="text-[#eaca9f] font-semibold text-sm pt-2">{group}</h3>}
        {onOpen && (
          <button
            className="block w-full text-left text-[var(--alpine-accent)] py-2"
            onClick={onOpen}
          >
            {caption}
          </button>
        )}
        <button
          className="text-left text-[var(--alpine-accent)] w-full font-semibold"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {!onOpen && caption}
          <span className="block text-sm">
            {expanded ? '− Hide' : onOpen ? '+ Workout details' : '+ Details'}
          </span>
        </button>
      </td>
      {children}
    </tr>
  );
}
