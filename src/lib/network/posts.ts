/**
 * Building a network from a table of posts: one row per post, with the account that wrote it,
 * the text, and optionally the account it replied to or reposted. Four kinds of network:
 *
 * - mentions: account → each @account named in the text (directed, weight = times);
 * - replies: account → the account in the reply/repost column (directed, weight = times);
 * - sharedHashtags: two accounts are tied when they used the same hashtag (undirected,
 *   weight = number of hashtags they share). Hashtags used by more than HASHTAG_LIMIT accounts
 *   are left out, because they would tie almost everyone, and are listed;
 * - accountHashtag: accounts and hashtags as two kinds of node, tied when an account used a
 *   hashtag (undirected, weight = posts).
 *
 * Accounts and hashtags are compared without case and without a leading @, so @Noor and noor
 * are the same account. Every account that wrote a post is a node, even with no ties. Arabic
 * handles and hashtags are read as written.
 */
import type { Graph, Node } from "./graph.ts";

export const POST_KINDS = ["mentions", "replies", "sharedHashtags", "accountHashtag"] as const;
export type PostKind = (typeof POST_KINDS)[number];
export type PostMapping = { author?: string; text?: string; replyTo?: string };

export const HASHTAG_LIMIT = 300;

export type PostsReport = {
  posts: number;
  /** Posts with no account; left out. */
  noAuthor: number;
  /** Posts that gave at least one tie. */
  withTies: number;
  /** Accounts with no ties at all. */
  isolated: number;
  hashtags: number;
  /** Hashtags left out of shared-hashtag ties because too many accounts used them. */
  bigHashtags: { tag: string; accounts: number }[];
};

// Letters, combining marks (Arabic diacritics), digits and underscore.
const HANDLE = /(?:^|[^\p{L}\p{M}\p{N}_@])@([\p{L}\p{M}\p{N}_](?:[\p{L}\p{M}\p{N}_.]*[\p{L}\p{M}\p{N}_])?)/gu;
const HASHTAG = /(?:^|[^\p{L}\p{M}\p{N}_&#])[#＃]([\p{L}\p{M}\p{N}_]+)/gu;

export const normAccount = (s: string) => s.trim().replace(/^@+/, "").toLowerCase();

export function mentionsIn(text: string) {
  return [...text.matchAll(HANDLE)].map((m) => m[1]);
}
export function hashtagsIn(text: string) {
  // A hashtag of digits only (#1) is a number, not a topic.
  return [...text.matchAll(HASHTAG)].map((m) => m[1]).filter((h) => !/^\p{N}+$/u.test(h));
}

export function graphFromPosts(header: string[], rows: string[][], mapping: PostMapping, kind: PostKind): { graph: Graph; report: PostsReport } {
  const iA = mapping.author ? header.indexOf(mapping.author) : -1;
  const iT = mapping.text ? header.indexOf(mapping.text) : -1;
  const iR = mapping.replyTo ? header.indexOf(mapping.replyTo) : -1;
  const report: PostsReport = { posts: rows.length, noAuthor: 0, withTies: 0, isolated: 0, hashtags: 0, bigHashtags: [] };
  const nodes = new Map<string, Node>();
  const edges = new Map<string, { source: string; target: string; weight: number }>();
  const directed = kind === "mentions" || kind === "replies";
  const node = (id: string, label: string, k: Node["kind"]) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, kind: k });
  };
  const tie = (a: string, b: string, w = 1) => {
    const k = directed || a <= b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    const prev = edges.get(k);
    if (prev) prev.weight += w;
    else edges.set(k, { source: a, target: b, weight: w });
  };
  if (iA < 0) return { graph: { nodes: [], edges: [], directed }, report: { ...report, noAuthor: rows.length } };

  const tagUsers = new Map<string, Set<string>>();
  const tagLabel = new Map<string, string>();
  /** The hashtags of each post, to count the posts that gave ties. */
  const tagged: string[][] = [];
  for (const r of rows) {
    const raw = (r[iA] ?? "").trim().replace(/^@+/, "");
    if (!raw) {
      report.noAuthor++;
      continue;
    }
    const a = raw.toLowerCase();
    node(a, raw, "account");
    const text = iT >= 0 ? (r[iT] ?? "") : "";
    let tied = false;
    if (kind === "mentions") {
      for (const m of mentionsIn(text)) {
        const b = m.toLowerCase();
        node(b, m, "account");
        tie(a, b);
        tied = true;
      }
    } else if (kind === "replies") {
      const to = iR >= 0 ? (r[iR] ?? "").trim().replace(/^@+/, "") : "";
      if (to) {
        node(to.toLowerCase(), to, "account");
        tie(a, to.toLowerCase());
        tied = true;
      }
    } else {
      const tags = hashtagsIn(text);
      for (const h of tags) {
        const k = h.toLowerCase();
        if (!tagLabel.has(k)) tagLabel.set(k, `#${h}`);
        if (!tagUsers.has(k)) tagUsers.set(k, new Set());
        tagUsers.get(k)!.add(a);
        if (kind === "accountHashtag") {
          node(`#${k}`, tagLabel.get(k)!, "hashtag");
          tie(a, `#${k}`);
          tied = true;
        }
      }
      if (kind === "sharedHashtags" && tags.length) tagged.push(tags.map((h) => h.toLowerCase()));
    }
    if (tied) report.withTies++;
  }
  report.hashtags = tagUsers.size;

  if (kind === "sharedHashtags") {
    for (const [tag, users] of tagUsers) {
      if (users.size > HASHTAG_LIMIT) {
        report.bigHashtags.push({ tag: tagLabel.get(tag)!, accounts: users.size });
        continue;
      }
      const list = [...users].sort();
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) tie(list[i], list[j]);
    }
    // A post counts when another account used one of its hashtags and that hashtag was kept.
    const ties = (k: string) => tagUsers.get(k)!.size > 1 && tagUsers.get(k)!.size <= HASHTAG_LIMIT;
    report.withTies = tagged.filter((tags) => tags.some(ties)).length;
    report.bigHashtags.sort((x, y) => y.accounts - x.accounts);
  }

  const touched = new Set<string>();
  for (const e of edges.values()) {
    touched.add(e.source);
    touched.add(e.target);
  }
  for (const id of nodes.keys()) if (!touched.has(id)) report.isolated++;
  return { graph: { nodes: [...nodes.values()], edges: [...edges.values()], directed }, report };
}

const GUESS = {
  author: ["author", "account", "user", "username", "screen_name", "handle", "from", "author_username", "user_screen_name"],
  text: ["text", "body", "content", "post", "tweet", "message", "full_text"],
  replyTo: ["reply_to", "in_reply_to", "in_reply_to_screen_name", "replied_to", "repost_of", "retweeted_user", "to"],
};
const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, "");
export function guessPostMapping(header: string[]): PostMapping {
  const find = (names: string[]) => names.map((n) => header.find((h) => norm(h) === norm(n))).find(Boolean);
  return { author: find(GUESS.author), text: find(GUESS.text), replyTo: find(GUESS.replyTo) };
}
