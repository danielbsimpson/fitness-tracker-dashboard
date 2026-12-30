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
      <strong className="block text-base">{title}</strong>
      <span className="text-slate-300">{info}</span>
    </>
  );
  return (
    <tr className={'hover:bg-white/[0.025] ' + className} data-expanded={expanded}>
      <td className="history-heading">
        {group && <h3 className="text-amber-200 pt-2">{group}</h3>}
        {onOpen && (
          <button className="block w-full text-left text-cyan-200 py-2" onClick={onOpen}>
            {caption}
          </button>
        )}
        <button
          className="text-left text-cyan-200 w-full"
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
