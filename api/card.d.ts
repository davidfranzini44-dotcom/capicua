// Types for card.js (plain JavaScript on purpose — see its header), so the tests can import it.
export const SITE: string;
export interface CardLink { kind: 'table' | 'night' | 'tournament'; key: 'sala' | 'noche' | 'torneo'; code: string }
export interface Card { title: string; description: string }
export function linkOf(params: URLSearchParams): CardLink | null;
export function cardText(kind: CardLink['kind'], peek: Record<string, unknown> | null): Card;
export function esc(s: string): string;
export function withCard(html: string, card: Card, url: string): string;
export function barePage(card: Card, url: string, origin: string): string;
declare const handler: { fetch(request: Request): Promise<Response> };
export default handler;
