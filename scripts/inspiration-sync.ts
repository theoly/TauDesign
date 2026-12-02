#!/usr/bin/env tsx
/**
 * Design Inspiration Catalog CLI
 *
 *   pnpm inspiration:sync [--category landing] [--dry-run]
 *   pnpm inspiration:enrich
 *   pnpm inspiration:search "minimal saas"
 *   pnpm inspiration:sources list|enable|disable <id>
 */
import {
  defaultCatalogRoot,
  enrichCatalog,
  listSources,
  loadRegistry,
  readCatalog,
  saveRegistry,
  syncSources,
} from '../src/services/inspiration/node';
import { searchInspiration } from '../src/services/inspiration/search';
import { formatInspirationBrief } from '../src/services/inspiration/promptBridge';

const argv = process.argv.slice(2);
const cmd = argv[0] ?? 'help';

async function main(): Promise<void> {
  const root = defaultCatalogRoot();
  process.env.TAUDESIGN_REPO_ROOT = process.env.TAUDESIGN_REPO_ROOT ?? process.cwd();

  switch (cmd) {
    case 'sync': {
      const dryRun = argv.includes('--dry-run');
      const category = argValue('--category');
      const registry = await loadRegistry(root);
      const sources = listSources(registry, { category, enabledOnly: true });
      if (!sources.length) {
        console.error('No enabled sources match filters. Enable RSS sources or pass API tokens for JSON APIs.');
        process.exit(1);
      }
      const report = await syncSources({
        catalogRoot: root,
        registry,
        sources,
        dryRun,
        downloadImages: !dryRun,
      });
      console.log(JSON.stringify({ catalogRoot: root, ...report }, null, 2));
      break;
    }
    case 'enrich': {
      const count = await enrichCatalog({ catalogRoot: root });
      console.log(JSON.stringify({ enriched: count, catalogRoot: root }, null, 2));
      break;
    }
    case 'search': {
      const q = argv.slice(1).filter((a) => !a.startsWith('--')).join(' ') || argValue('--q') || '';
      const category = argValue('--category');
      const items = await readCatalog(root);
      const hits = searchInspiration(items, { q, category, limit: 10 });
      console.log(formatInspirationBrief(hits.map((h) => h.item)));
      console.log('\n---\n');
      console.log(JSON.stringify(hits.map((h) => ({ score: h.score, id: h.item.id, title: h.item.title, url: h.item.canonicalUrl })), null, 2));
      break;
    }
    case 'sources': {
      const sub = argv[1] ?? 'list';
      const registry = await loadRegistry(root);
      if (sub === 'list') {
        console.log(JSON.stringify(registry.sources.map((s) => ({ id: s.id, enabled: s.enabled, adapter: s.adapter, categories: s.categories })), null, 2));
        break;
      }
      if (sub === 'enable' || sub === 'disable') {
        const id = argv[2];
        if (!id) throw new Error('usage: sources enable|disable <sourceId>');
        const source = registry.sources.find((s) => s.id === id);
        if (!source) throw new Error(`unknown source: ${id}`);
        source.enabled = sub === 'enable';
        await saveRegistry(root, { ...registry, sources: registry.sources.map((s) => (s.id === id ? source : s)) });
        console.log(JSON.stringify({ id, enabled: source.enabled }, null, 2));
        break;
      }
      throw new Error('usage: sources list|enable|disable <id>');
    }
  case 'help':
  default:
      console.log(`TauDesign Inspiration CLI

  pnpm inspiration:sync [--category <cat>] [--dry-run]
  pnpm inspiration:enrich
  pnpm inspiration:search <query> [--category <cat>]
  pnpm inspiration:sources list|enable|disable <sourceId>

Catalog root: ${root}
Set TAUDESIGN_INSPIRATION_DIR to override.
Behance/Dribbble: set BEHANCE_API_TOKEN / DRIBBBLE_ACCESS_TOKEN and enable sources.`);
  }
}

function argValue(flag: string): string | undefined {
  const i = argv.indexOf(flag);
  if (i === -1) return undefined;
  return argv[i + 1];
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});