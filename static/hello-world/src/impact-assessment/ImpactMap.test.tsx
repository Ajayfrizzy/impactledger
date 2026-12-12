/// <reference types="node" />
import { writeFileSync, mkdirSync } from 'node:fs';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import fixture from './impact-map.fixture.json';
import { graphContext } from './graph-context-contract';
import { validateMap, canonicalId, candidate } from './map-contract';
import { ImpactMap } from './ImpactMap';
vi.mock('@forge/bridge', () => ({ router: { navigate: vi.fn() } }));
afterEach(cleanup);
const observation = () => graphContext(structuredClone(fixture), fixture.data.decisionId, 4);
it('validates real local normalized fixture and canonical Jira/Graph identities', () => {
  const data = observation();
  expect(canonicalId('work-item', '1', data.siteId, data.graph.binding)).toBe(
    canonicalId(
      'work-item',
      `ari:cloud:jira:${data.siteId}:issue/1`,
      data.siteId,
      data.graph.binding,
    ),
  );
  expect(data.graph.nodes.filter((n) => n.type === 'goal')).toHaveLength(1);
  expect(data.graph.nodes.some((n) => n.label.includes('API-12'))).toBe(true);
  expect(data.graph.nodes.some((n) => n.label.includes('WEB-8'))).toBe(true);
  expect(data.graph.edges.some((e) => e.kind === 'issue-project')).toBe(true);
  expect(data.graph.edges.some((e) => e.pathIds.length > 1)).toBe(true);
});
it('rejects dangling edges and invalid provider-kind evidence without sanitizing', () => {
  const graph = observation().graph;
  const dangling = structuredClone(graph);
  dangling.edges[0].target = 'foreign';
  expect(() => validateMap(dangling)).toThrow();
  const forged = structuredClone(graph);
  forged.evidence[0].provider = 'jira-rest';
  forged.evidence[0].kind = 'team-space';
  expect(() => validateMap(forged)).toThrow();
});
it('renders SVG selection, actual viewport controls and equal list inspection/candidate flow', () => {
  const data = observation();
  const view = render(<ImpactMap observation={data} />);
  const svg = screen.getByRole('group', { name: 'Interactive authorized impact map' });
  const box = svg.getAttribute('viewBox');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(svg.getAttribute('viewBox')).not.toBe(box);
  fireEvent.click(screen.getByRole('button', { name: 'Pan right' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fit to view' }));
  expect(svg.getAttribute('viewBox')).toBe(box);
  const first = within(svg)
    .getAllByRole('button')
    .find((e) => e.getAttribute('aria-label')?.startsWith('Inspect relationship'));
  expect(first).toBeTruthy();
  fireEvent.keyDown(first!, { key: 'Enter' });
  expect(screen.getByRole('heading', { name: 'Evidence inspector' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Use accessible list' }));
  const list = screen.getByRole('generic', { name: 'Accessible impact map list' });
  expect(list).toBeTruthy();
  const edge = data.graph.edges.find((e) =>
    ['issue-goal', 'space-team', 'team-space', 'issue-relationship', 'explicit-link'].includes(
      e.kind,
    ),
  )!;
  const from = data.graph.nodes.find((n) => n.id === edge.source)!,
    to = data.graph.nodes.find((n) => n.id === edge.target)!;
  const button = within(list).getByRole('button', {
    name: `Inspect relationship ${edge.label}: ${from.label} → ${to.label}`,
  });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Select resolution candidate' }));
  expect(screen.getByRole('status').textContent).toContain('No case was created');
  expect(candidate(data.graph, edge, edge.pathIds[0], data).schemaVersion).toBe(
    'impactledger.resolution-candidate.v2',
  );
  fireEvent.change(screen.getByLabelText('Search observed nodes'), {
    target: { value: 'does-not-exist' },
  });
  expect(screen.getByText('No observed nodes match these filters.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear map filters' }));
  expect(within(list).getAllByRole('button').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Use visual map' }));
  mkdirSync('../../docs/archive/reports/evidence/M3.5', { recursive: true });
  writeFileSync(
    '../../docs/archive/reports/evidence/R-G03B/fictional-impact-map.svg',
    view.container.querySelector('svg')!.outerHTML,
  );
  writeFileSync(
    '../../docs/archive/reports/evidence/R-G03B/fictional-ui.html',
    '<!-- Fictional local automated fixture; not hosted verification -->\n' +
      view.container.innerHTML,
  );
});
it('keeps same-label records distinct and filters by category/provider locally', () => {
  const data = observation();
  const copies = data.graph.nodes.filter((n) => n.type === 'decision');
  copies.forEach((n) => {
    n.label = 'Same fictional label';
  });
  render(<ImpactMap observation={data} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use accessible list' }));
  fireEvent.change(screen.getByLabelText('Node category'), { target: { value: 'decision' } });
  expect(
    screen.getAllByRole('button', { name: 'Inspect decision: Same fictional label' }),
  ).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('Evidence provider'), {
    target: { value: 'teamwork-graph' },
  });
  expect(screen.getByText('No observed nodes match these filters.')).toBeTruthy();
});

it('rejects contradictory observation proof and foreign candidate parent/path', () => {
  const raw = structuredClone(fixture);
  raw.data.graph.evidence[0].observedAt = '2026-11-27T00:00:00.000Z';
  expect(() => graphContext(raw, raw.data.decisionId, 4)).toThrow();
  const data = observation();
  const edge = data.graph.edges.find((e) => e.kind === 'issue-goal')!;
  expect(() =>
    candidate(data.graph, edge, edge.pathIds[0], {
      ...data,
      decisionId: 'decision_' + 'f'.repeat(32),
    }),
  ).toThrow();
  expect(() => candidate(data.graph, edge, 'f'.repeat(64), data)).toThrow();
});
it('keeps distinct Jira relationship types individually inspectable with distinct candidates', () => {
  const data = observation(),
    edges = data.graph.edges.filter((e) => e.kind === 'issue-relationship');
  const from = edges[0],
    other = edges.find(
      (e) => e.source === from.source && e.target === from.target && e.id !== from.id,
    )!;
  expect(other).toBeTruthy();
  const a = candidate(data.graph, from, from.pathIds[0], data),
    b = candidate(data.graph, other, other.pathIds[0], data);
  expect(a.edgeId).not.toBe(b.edgeId);
  expect(a.evidenceRef.relationshipType).not.toBe(b.evidenceRef.relationshipType);
  const select = vi.fn();
  render(<ImpactMap observation={data} onCandidate={select} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use accessible list' }));
  for (const edge of [from, other]) {
    const source = data.graph.nodes.find((n) => n.id === edge.source)!,
      target = data.graph.nodes.find((n) => n.id === edge.target)!;
    fireEvent.click(
      screen.getByRole('button', {
        name: `Inspect relationship ${edge.label}: ${source.label} → ${target.label}`,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Select resolution candidate' }));
  }
  expect(select).toHaveBeenCalledTimes(2);
  expect(select.mock.calls[0][0].edgeId).not.toBe(select.mock.calls[1][0].edgeId);
});
it('renders actual case nodes and navigates to authored case detail without exposing private evidence', async () => {
  const { default: raw } = await import('../cases/case-map.fixture.json');
  const data = graphContext(structuredClone(raw), raw.data.decisionId, 4),
    open = vi.fn();
  render(<ImpactMap observation={data} onOpenCase={open} />);
  fireEvent.click(screen.getByRole('button', { name: 'Use accessible list' }));
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Inspect case: Assess service migration' })[0],
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open authorized record' }));
  expect(open).toHaveBeenCalledWith(expect.stringMatching(/^impactcase_/));
  expect(document.body.textContent).not.toContain('creationToken');
});
