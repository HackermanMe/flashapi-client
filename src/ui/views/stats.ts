import type { Choice, StatsController } from '../stats.js';
import { classes, errorBox, type Node, type Ui } from './core.js';
import type { StatsProps } from './props.js';

/** The end of the scale: 1, 2 or 5 and zeros, so that it reads well. */
export function niceEnd(value: number): number {
  if (value === 0) return 0;
  const power = 10 ** Math.floor(Math.log10(Math.abs(value)));
  return Math.sign(value) * [1, 2, 5, 10].find((step) => step * power >= Math.abs(value) * (1 - 1e-9))! * power;
}

export function statsView(ui: Ui, stats: StatsController, props: StatsProps): Node {
  const { h, id } = ui;
  const { texts, period, groups, metrics } = stats;
  const { figures, total, truncated, loading, error, groupBy, metric } = stats.getState();
  const { lang, className } = props;
  const digits = figures.some((figure) => figure.value !== null && !Number.isInteger(figure.value)) ? 2 : 0;
  const count = (value: number) => value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const short = (value: number) => value.toLocaleString(lang, { maximumFractionDigits: 2, notation: Math.abs(value) >= 10_000 ? 'compact' : 'standard' });
  const show = (value: number | null): Node => value === null ? h('span', { class: 'flash-table-none' }, '-') : count(value);

  const picker = (name: string, label: string, choices: Choice[], value: string, choose: (value: string) => void): Node =>
    h('label', { class: 'flash-stats-pick' }, h('span', null, label), h('select', {
      id: `${id}-${name}`, class: 'flash-form-select', value, onChange: (event: any) => choose(event.target.value),
    }, choices.map((choice) => h('option', { key: choice.value, value: choice.value }, choice.label))));

  const values = figures.map((figure) => figure.value ?? 0);
  // the columns have a scale to read, the bars have their number beside them
  const end = period ? niceEnd : (value: number) => value;
  const high = end(Math.max(0, ...values));
  const low = end(Math.min(0, ...values));
  const span = high - low || 1;
  const place = (value: number) => ({ '--_from': `${(Math.min(value, 0) - low) / span * 100}%`, '--_long': `${Math.abs(value) / span * 100}%` });
  const title = (choices: Choice[], value: string) => choices.find((choice) => choice.value === value)?.label ?? value;

  /** The name, a bar and the number: a table that is also the chart. */
  const table = (bars: boolean): Node => h('table', { class: 'flash-stats-bars' },
    h('thead', { class: bars ? 'flash-hidden' : undefined }, h('tr', null,
      h('th', { scope: 'col' }, title(groups, groupBy)), h('th', { scope: 'col', colspan: bars ? 2 : 1 }, title(metrics, metric)))),
    h('tbody', null, figures.map((figure) => h('tr', { key: figure.key },
      h('th', { scope: 'row' }, h('span', null, figure.label)),
      bars && h('td', { class: 'flash-stats-track', 'aria-hidden': 'true' },
        h('span', { class: classes('flash-stats-bar', (figure.value ?? 0) < 0 && 'flash-stats-under'), style: place(figure.value ?? 0) })),
      h('td', { class: 'flash-stats-value' }, show(figure.value))))));

  // records without a date have no place on the axis of time
  const dated = figures.filter((figure) => figure.key !== 'null');
  const undated = figures.find((figure) => figure.key === 'null');

  const columns = (): Node => {
    const half = low === 0 && (metric !== 'count' || high % 2 === 0);
    const marks = [...new Set([high, ...(half ? [high / 2] : []), 0, low])];
    const named = Math.max(1, Math.ceil(dated.length / 6));
    return [
      h('div', { key: 'columns', class: 'flash-stats-columns', 'aria-hidden': 'true' },
        h('div', { class: 'flash-stats-scale' }, marks.map((mark) => h('span', { key: mark, style: { '--_from': `${(mark - low) / span * 100}%` } }, short(mark)))),
        h('div', { class: classes('flash-stats-plot', half && 'flash-stats-half') }, dated.map((figure, index) => h('div', { key: figure.key, class: 'flash-stats-column' },
          h('span', { class: classes('flash-stats-bar', (figure.value ?? 0) < 0 && 'flash-stats-under'), style: place(figure.value ?? 0) }),
          h('span', { class: classes('flash-stats-tip', index > dated.length / 2 && 'flash-stats-tip-left') }, h('strong', null, show(figure.value)), figure.label),
          index % named === 0 && index <= dated.length - named / 2 && h('span', { class: 'flash-stats-when' }, figure.label))))),
      undated && h('p', { key: 'undated', class: 'flash-text' }, `${undated.label}: `, show(undated.value)),
      h('details', { key: 'table', class: 'flash-stats-details' }, h('summary', null, texts.figuresTable), table(false)),
    ];
  };

  return h('div', { class: classes('flash-stats', className), 'aria-busy': loading ? 'true' : 'false' },
    h('div', { class: 'flash-stats-head' },
      props.metric === undefined && metrics.length > 1 && picker('metric', texts.figuresOf, metrics, metric, (value) => stats.choose({ metric: value })),
      props.groupBy === undefined && groups.length > 0 && picker('group', texts.figuresBy, groups, groupBy, (value) => stats.choose({ groupBy: value })),
      !error && figures.length > 0 && h('p', { class: 'flash-stats-total' }, texts.figuresTotal(total))),
    errorBox(h, error, { label: texts.retry, onClick: () => stats.mount() }),
    loading && figures.length === 0 && [0, 1, 2].map((line) => h('span', { key: line, class: 'flash-table-skeleton' })),
    !loading && !error && total === 0 && h('p', { class: 'flash-text' }, texts.figuresEmpty),
    total > 0 && figures.length > 0 && h('div', { class: 'flash-stats-chart' }, period && dated.length > 1 ? columns() : table(true)),
    truncated && h('p', { class: 'flash-text' }, period ? texts.figuresLatest : texts.figuresLargest(figures.length)),
  );
}
