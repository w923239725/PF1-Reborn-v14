const MODULE = 'foundry-mcp-bridge';
const TOKEN = /^Scene\.([\w-]+)\.Token\.([\w-]+)$/u;
const SOURCES = ['pack', 'world', 'token'];
const ACTORS = ['character', 'npc'];
const ITEMS = ['gear', 'spell', 'feat', 'buff', 'race', 'class', 'skill', 'trait'];
const GEAR = ['gear', 'weapon', 'armor', 'shield', 'accessory', 'magic'];
const SOURCE_FILTERS = ['sourceBook', 'sourcePack'];
const SOURCE_FIELDS = [...SOURCE_FILTERS, 'sourcePage', 'contentId', 'availability', 'reason', 'missingSource'];
const fold = value => value.trim().toLowerCase();
const fail = message => { throw new Error(`PF1 Reborn: ${message}`); };
const values = collection => collection?.contents ?? (collection?.values ? [...collection.values()] :
  collection?.[Symbol.iterator] ? [...collection] : []);

function text(value, field, empty = false) {
  if (typeof value !== 'string' || (!empty && !value.trim())) fail(`invalid ${field}`);
  return value.trim();
}

function allowedFields(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('invalid filters or options');
  for (const key of Object.keys(value)) {
    if (value[key] !== undefined && !fields.includes(key)) fail(`unsupported field: ${key}`);
  }
}

function integer(value, field, max, min = 0) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`invalid ${field}`);
  return value;
}

function apiMethod(game, name) {
  const api = game.system.api?.v1;
  if (typeof api?.[name] !== 'function') fail(`system API v1.${name} is unavailable`);
  return api[name].bind(api);
}

function exact(rows, identifier, label, names) {
  const ids = rows.filter(row => row.id === identifier);
  const matches = ids.length ? ids : rows.filter(row =>
    names(row).some(name => typeof name === 'string' && fold(name) === fold(identifier)));
  if (matches.length > 1) fail(`ambiguous ${label}; specify an ID`);
  if (!matches.length) fail(`${label} not found`);
  return matches[0];
}

function decodedToken(identifier) {
  const match = TOKEN.exec(identifier);
  if (!match && identifier.startsWith('Scene.')) fail('invalid token UUID');
  return match;
}

function actorSummary(game, raw) {
  const identifier = text(raw, 'character identifier');
  const token = decodedToken(identifier);
  const actorId = token ? identifier :
    exact(values(game.actors).filter(a=>a.visible && a.testUserPermission(game.user,'OBSERVER')),
      identifier, 'character', actor => [actor.name]).id;
  const summary = token
    ? apiMethod(game, 'getTokenSummary')(token[1], token[2])
    : apiMethod(game, 'getActorSummary')(actorId);
  if (!summary?.id || !summary.name || !summary.type || !Array.isArray(summary.items) ||
      !Array.isArray(summary.conditions) || !summary.hp || !summary.ac) fail('invalid character summary');
  return { actorId, token, summary };
}

function conditions(summary) {
  return [...new Set(summary.conditions)].map(name => ({
    id: `condition:${name}`, name, disabled: false,
  }));
}

function sourceMetadata(row) {
  return Object.fromEntries(SOURCE_FIELDS.filter(key => row[key] !== undefined).map(key => [key, row[key]]));
}

function itemSystem(item) {
  return {
    description: { value: item.description },
    contentId: item.contentId,
    ...sourceMetadata(item),
    aliases: item.aliases,
    level: item.level,
    quantity: item.quantity,
    equipped: item.equipped,
    ...(item.type === 'gear' && { subtype: item.subtype, price: item.price, weight: item.weight,
      category: item.category, bundle: item.bundle, weapon: item.weapon, armor: item.armor, magic: item.magic,
      defense: item.defense, dexCap: item.dexCap, penalty: item.penalty, manual: item.manual }),
  };
}

function spellcasting(book) {
  if (!Array.isArray(book?.slots)) fail('invalid spellbook summary');
  const entries = new Map();
  for (const { book: name, level, ...slot } of book.slots) {
    text(name, 'spellbook name');
    integer(level, 'spellbook slot level', 9);
    const entry = entries.get(name) ?? { name, type: 'spellcasting', slots: {} };
    if (Object.hasOwn(entry.slots, level)) fail('ambiguous spellbook slot');
    entry.slots[level] = slot;
    entries.set(name, entry);
  }
  return [...entries.values()];
}

function getCharacter(game, data) {
  if (data.characterId !== undefined && data.characterName !== undefined &&
      data.characterId !== data.characterName) fail('specify one character identifier');
  const { actorId, token, summary } = actorSummary(game, data.characterId ?? data.characterName);
  const book = token ? summary.spellbook : apiMethod(game, 'getSpellbookSummary')(actorId);
  return {
    id: actorId,
    name: summary.name,
    type: summary.type,
    ...sourceMetadata(summary),
    system: {
      level: summary.level,
      details: { race: summary.race, class: summary.classes },
      abilities: summary.abilities,
      attributes: { hp: summary.hp, ac: { value: summary.ac.normal, touch: summary.ac.touch, flat: summary.ac.flat } },
      saves: Object.fromEntries(Object.entries(summary.saves ?? {}).map(([key, value]) => [key, { value }])),
      skills: Object.fromEntries(Object.entries(summary.skills ?? {}).filter(([, value]) => typeof value === 'number')
        .map(([key, value]) => [key, { value }])),
    },
    items: summary.items.map(item => ({ id: item.id, name: item.name, type: item.type,
      ...sourceMetadata(item), system: itemSystem(item) })),
    effects: conditions(summary),
    spellcasting: spellcasting(book),
  };
}

async function searchCharacterItems(game, dataAccess, data) {
  const query = fold(text(data.query ?? '', 'query', true));
  const type = fold(text(data.type ?? '', 'item type', true));
  const category = fold(text(data.category ?? '', 'item category', true));
  const limit = integer(data.limit ?? 20, 'limit', 1000, 1);
  const categories = {
    cantrip: item => item.type === 'spell' && item.level === 0,
    equipped: item => item.equipped === true,
    carried: item => item.carried === true,
  };
  if (category && !Object.hasOwn(categories, category)) fail(`unsupported item category: ${category}`);
  const audit = { characterIdentifier: text(data.characterIdentifier, 'character identifier'), query, type, category };
  await dataAccess.auditLog('searchCharacterItems', audit, 'attempt');
  const { actorId, summary } = actorSummary(game, data.characterIdentifier);
  const rows = [...summary.items, ...conditions(summary).map(row => ({ ...row, type: 'effect', scope: 'actor' }))];
  const matches = rows.filter(item => (!type || fold(item.type) === type ||
      (item.type === 'gear' && item.subtype === type && GEAR.includes(type))) &&
    (!category || categories[category](item)) &&
    [item.id, item.name, item.contentId, item.description?.replace(/<[^>]*>/gu, ''), ...(item.aliases ?? [])]
      .some(value => typeof value === 'string' && fold(value).includes(query))).slice(0, limit);
  await dataAccess.auditLog('searchCharacterItems', { ...audit, characterId: actorId, matchCount: matches.length }, 'success');
  if (JSON.stringify(actorSummary(game,actorId).summary)!==JSON.stringify(summary)) fail('character changed during search');
  return { characterId: actorId, characterName: summary.name, matches, totalMatches: matches.length,
    ...(data.query ? { query: data.query } : {}), ...(data.type ? { type: data.type } : {}),
    ...(data.category ? { category: data.category } : {}) };
}

function findItem(items, identifier) {
  return exact(items, identifier, 'item', item => [item.name, item.contentId, ...(item.aliases ?? [])]);
}

function getCharacterEntity(game, data) {
  const { summary } = actorSummary(game, data.characterIdentifier);
  const identifier = text(data.entityIdentifier, 'entity identifier');
  if (identifier === 'pf1-reborn:summary') {
    return { success: true, entityType: 'item', entity: { id: identifier, name: 'PF1 Reborn · Summary',
      type: 'pf1-reborn:summary', system: { pf1Reborn: summary }, effects: [] } };
  }
  const rows = [...summary.items.map(item => ({ ...item, entityType: 'item' })),
    ...conditions(summary).map(effect => ({ ...effect, entityType: 'effect' }))];
  const row = exact(rows, identifier, 'entity', entity => [entity.name, entity.contentId, ...(entity.aliases ?? [])]);
  if (row.entityType === 'effect') {
    return { success: true, entityType: 'effect', entity: { id: row.id, name: row.name, disabled: false, scope: 'actor' } };
  }
  return { success: true, entityType: 'item', entity: {
    id: row.id, name: row.name, type: row.type, description: row.description,
    ...sourceMetadata(row), system: itemSystem(row), effects: [],
  } };
}

function sourceId(value, field) {
  const id = fold(text(value, field));
  if (!/^[a-z][a-z0-9-]{0,63}$/u.test(id) || id in Object.prototype) fail(`invalid ${field}`);
  return id;
}

function catalogFilters(raw, defaultLimit) {
  allowedFields(raw, [...SOURCE_FILTERS, 'type', 'book', 'level', 'source', 'limit', 'size', 'creatureType', 'challengeRating',
    'hasSpells', 'spellcaster', 'traits']);
  const filters = { limit: integer(raw.limit ?? defaultLimit, 'limit', 1000, 1) };
  for (const key of ['type', 'book', 'size', 'creatureType']) {
    if (raw[key] !== undefined) filters[key] = fold(text(raw[key], key));
  }
  for (const key of SOURCE_FILTERS) {
    if (raw[key] !== undefined) filters[key] = sourceId(raw[key], key);
  }
  if (raw.level !== undefined) filters.level = integer(raw.level, 'level', 30);
  if (raw.source !== undefined) {
    if (!SOURCES.includes(raw.source)) fail('invalid source');
    filters.source = raw.source;
  }
  const cr = raw.challengeRating;
  if (cr !== undefined) {
    const valid = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
    if (valid(cr)) filters.challengeRating = cr;
    else {
      allowedFields(cr, ['min', 'max']);
      if ((cr.min === undefined && cr.max === undefined) || (cr.min !== undefined && !valid(cr.min)) ||
          (cr.max !== undefined && !valid(cr.max)) || cr.min > cr.max) fail('invalid challenge rating range');
      filters.challengeRating = { ...(cr.min !== undefined ? { min: cr.min } : {}),
        ...(cr.max !== undefined ? { max: cr.max } : {}) };
    }
  }
  for (const key of ['hasSpells', 'spellcaster']) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== 'boolean') fail(`invalid ${key}`);
    setFilter(filters, 'hasSpells', raw[key]);
  }
  if (raw.traits !== undefined) {
    if (!Array.isArray(raw.traits)) fail('invalid traits');
    filters.traits = [...new Set(raw.traits.map(trait => fold(text(trait, 'trait'))))];
  }
  return filters;
}

function setFilter(filters, key, value) {
  if (filters[key] !== undefined && filters[key] !== value) fail(`conflicting ${key} filters`);
  filters[key] = value;
}

function compendiumQuery(rawQuery, filters) {
  const terms = [];
  let spellSyntax = false;
  const hasSourceFilter = SOURCE_FILTERS.some(key => filters[key] !== undefined);
  const query = text(rawQuery === undefined && hasSourceFilter ? '' : rawQuery, 'query', hasSourceFilter);
  for (const word of query.split(/\s+/u)) {
    if (/^gear:/iu.test(word)) {
      const subtype = fold(word.slice(5));
      if (subtype !== 'all' && !GEAR.includes(subtype)) fail('unsupported gear subtype');
      setFilter(filters, 'type', 'gear');
      if (subtype !== 'all') setFilter(filters, 'subtype', subtype);
      continue;
    }
    const sourceField = /^(sourceBook|sourcePack):(.*)$/iu.exec(word);
    if (sourceField) {
      const key = fold(sourceField[1]) === 'sourcebook' ? 'sourceBook' : 'sourcePack';
      setFilter(filters, key, sourceId(sourceField[2], key));
      continue;
    }
    const field = /^(book|level):(.+)$/iu.exec(word);
    const shorthand = /^([a-z][a-z0-9_-]*):(\d+)$/iu.exec(word);
    const book = value => {
      if (!/^[a-z][a-z0-9_-]*$/iu.test(value)) fail('invalid spellbook');
      setFilter(filters, 'book', fold(value));
    };
    const level = value => {
      if (!/^\d$/u.test(value)) fail('invalid spell level');
      setFilter(filters, 'level', Number(value));
    };
    if (field) {
      spellSyntax = true;
      if (fold(field[1]) === 'book') book(field[2]);
      else level(field[2]);
    } else if (shorthand) {
      spellSyntax = true;
      book(shorthand[1]);
      level(shorthand[2]);
    } else if (/^(book|level):/iu.test(word)) fail('invalid spell query');
    else terms.push(word);
  }
  if (spellSyntax || filters.book) {
    setFilter(filters, 'type', 'spell');
    if (filters.level !== undefined) integer(filters.level, 'spell level', 9);
  }
  return terms.join(' ');
}

async function catalog(game, query, filters) {
  const rows = await apiMethod(game, 'searchCatalog')(query, filters);
  if (!Array.isArray(rows) || rows.some(hit => !hit?.id || !hit.name || !hit.type || !hit.uuid ||
      (filters.source && hit.source !== filters.source) || (filters.type && hit.type !== filters.type) ||
      (filters.subtype && hit.subtype !== filters.subtype) ||
      (hit.source === 'pack' && !hit.pack))) fail('invalid catalog response');
  return rows;
}

function uniqueHits(rows) {
  return [...new Map(rows.map(hit => [hit.uuid, hit])).values()];
}

function formatHit(hit) {
  const { source, uuid, pack, level, size, creatureType, description } = hit;
  // The 0.8.4 Node formatter drops custom fields but reads system.description.value.
  const notice = hit.availability ? `[availability=${hit.availability}${hit.reason ? `; reason=${hit.reason}` : ''}] ` : '';
  return {
    ...hit,
    id: source === 'token' ? uuid : hit.id,
    packLabel: source === 'pack' ? (hit.packLabel ?? pack) : source === 'world' ? 'World actors' : 'Visible tokens',
    system: { level, size, details: { cr: hit.challengeRating, type: creatureType ? { value: creatureType } : undefined },
      description: { value: notice + (description ?? '') } },
  };
}

async function searchCompendium(game, data) {
  const filters = catalogFilters(data.filters ?? {}, 50);
  setFilter(filters, 'source', 'pack');
  const query = compendiumQuery(data.query, filters);
  const family = data.packType === undefined ? '' : fold(text(data.packType, 'pack type'));
  if (family && family !== 'actor' && family !== 'item') fail('unsupported compendium pack type');
  const types = family === 'actor' ? ACTORS : family === 'item' ? ITEMS : undefined;
  if (types && filters.type && !types.includes(filters.type)) fail('conflicting compendium pack and item types');
  if (family && !filters.type) filters.packType = family === 'actor' ? 'Actor' : 'Item';
  const hits = await catalog(game, query, filters);
  return uniqueHits(hits).filter(hit=>!types || types.includes(hit.type)).slice(0, filters.limit).map(formatHit);
}

function sceneById(game, id) {
  return game.scenes?.get?.(id) ?? values(game.scenes).find(scene => scene.id === id);
}

function visibleToken(token) {
  return token?.hidden === false && token.object?.isVisible === true;
}

function visibleHit(game, hit) {
  const match = TOKEN.exec(hit.uuid);
  if (!match) fail('invalid token catalog UUID');
  const scene = sceneById(game, match[1]);
  return scene===game.scenes.active && values(scene?.tokens).some(token => token.id === match[2] && visibleToken(token));
}

async function listCreatures(game, data) {
  const filters = catalogFilters(data, 100);
  setFilter(filters, 'type', 'npc');
  if (filters.book) fail('spellbook filter cannot be applied to creatures');
  const sources = filters.source ? [filters.source] : SOURCES;
  const rows=[];
  for (const source of sources) rows.push(...await catalog(game, '', { ...filters, source }));
  const creatures = uniqueHits(rows).filter(hit => hit.source !== 'token' || visibleHit(game, hit))
    .sort((a, b) => (a.challengeRating ?? Infinity) - (b.challengeRating ?? Infinity) ||
      a.name.localeCompare(b.name) || a.uuid.localeCompare(b.uuid))
    .slice(0, filters.limit).map(formatHit);
  const packs = [...new Set(rows.filter(hit => hit.source === 'pack').map(hit => hit.pack))];
  const counts = new Map();
  for (const { packLabel } of creatures) counts.set(packLabel, (counts.get(packLabel) ?? 0) + 1);
  return { creatures, searchSummary: {
    packsSearched: packs.length, topPacks: packs.slice(0, 5).map(id => ({ id, label: id })),
    totalCreaturesFound: creatures.length, resultsByPack: Object.fromEntries(counts), criteria: data,
    searchMethod: 'pf1-reborn-api-v1',
    // Node 0.8.4 drops PF1-specific fields from individual creature rows.
    pf1Reborn: creatures.map(hit => {
      const { id, uuid, source, challengeRating, creatureType, traits, hasSpells } = hit;
      return { id, uuid, source, challengeRating, creatureType, traits, hasSpells, ...sourceMetadata(hit) };
    }),
  } };
}

function resolveTargets(game, actor, raw) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) fail('invalid targets');
  if (!raw.length) return [];
  const scene = actor.token ? sceneById(game, actor.token[1]) : game.scenes?.active;
  if (!scene?.id) fail('no scene available for targets');
  const tokens = values(scene.tokens).filter(visibleToken);
  const ids = raw.map(value => {
    const identifier = text(value, 'target');
    const uuid = decodedToken(identifier);
    if (uuid && uuid[1] !== scene.id) fail('target is not in the acting scene');
    let token;
    if (fold(identifier) === 'self') {
      const candidates = tokens.filter(row => actor.token ? row.id === actor.token[2] : row.actorId === actor.actorId);
      if (candidates.length !== 1) fail('self target is missing or ambiguous; specify a token ID');
      [token] = candidates;
    } else {
      token = exact(tokens, uuid?.[2] ?? identifier, 'target', row => uuid ? [] : [row.name]);
    }
    if (!visibleToken(token)) fail('target not available');
    apiMethod(game, 'getTokenSummary')(scene.id, token.id);
    return token.id;
  });
  if (new Set(ids).size !== ids.length) fail('duplicate targets');
  return ids;
}

async function useItem(game, dataAccess, data) {
  if (game.settings.get(MODULE, 'allowWriteOperations') !== true) fail('bridge write operations are disabled');
  const options = data.options === undefined ? {} : data.options;
  allowedFields(options, ['consume', 'skipDialog', 'spellLevel']);
  // Node injects consume=true and skipDialog=true even when omitted. Neither can bypass GM confirmation.
  if ((options.consume !== undefined && options.consume !== true) || options.spellLevel !== undefined ||
      (options.skipDialog !== undefined && typeof options.skipDialog !== 'boolean')) fail('unsupported item use options');
  const request = apiMethod(game, 'requestItemUse');
  const actorIdentifier = text(data.actorIdentifier, 'actor identifier');
  const itemIdentifier = text(data.itemIdentifier, 'item identifier');
  let audit = { actorIdentifier, itemIdentifier };
  await dataAccess.auditLog('useItem', audit, 'attempt');
  let actor, item, result;
  try {
    if (game.settings.get(MODULE, 'enabled') !== true ||
        game.settings.get(MODULE, 'allowWriteOperations') !== true) fail('bridge or write operations were disabled');
    actor = actorSummary(game, actorIdentifier);
    item = findItem(actor.summary.items, itemIdentifier);
    const targets = resolveTargets(game, actor, data.targets);
    audit = { ...audit, actorId: actor.actorId, itemId: item.id, itemName: item.name, targets };
    result = await request(actor.actorId, item.id, targets);
    if (result?.status !== 'pending' || typeof result.requestId !== 'string' || !result.requestId.trim()) {
      fail('item use did not return a pending GM request');
    }
  } catch (error) {
    await dataAccess.auditLog('useItem', audit, 'failure', error instanceof Error ? error.message : 'Unknown error');
    throw error;
  }
  await dataAccess.auditLog('useItem', { ...audit, requestId: result.requestId, status: 'pending' }, 'success');
  return { success: true, status: 'pending', requestId: result.requestId, requiresGMInteraction: true,
    actorName: actor.summary.name, itemName: item.name,
    message: 'Item use is pending GM confirmation in Foundry VTT; nothing has been applied.' };
}

function freezeResult(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeResult(child);
    Object.freeze(value);
  }
  return value;
}

export async function routePf1(game, dataAccess, route, data) {
  const user=game.user;
  const verify=()=>{
    if (!user?.isGM || game.user!==user || game.system.id!=='pf1-reborn' ||
        game.settings.get(MODULE, 'enabled')!==true) fail('bridge is disabled');
  };
  verify();
  let result;
  switch (route) {
    case 'getCharacterInfo': result=getCharacter(game, data);break;
    case 'getCharacterEntity': result=getCharacterEntity(game, data);break;
    case 'searchCharacterItems': result=await searchCharacterItems(game, dataAccess, data);break;
    case 'searchCompendium': result=await searchCompendium(game, data);break;
    case 'listCreaturesByCriteria': result=await listCreatures(game, data);break;
    case 'useItem': result=await useItem(game, dataAccess, data);break;
    default: fail('unsupported route');
  }
  verify();
  const rows=route==='listCreaturesByCriteria'?result.creatures:route==='searchCompendium'?result:[];
  for (const hit of rows) {
    if (hit.source==='pack') {
      const pack=game.packs.get(hit.pack);
      if (!pack?.visible || !pack.testUserPermission(user,'OBSERVER') || !pack.index.has(hit.id)) fail('pack changed during search');
    } else if (hit.source==='token') {
      if (!visibleHit(game,hit)) fail('scene changed during search');
      const [,scene,id]=decodedToken(hit.uuid);
      apiMethod(game,'getTokenSummary')(scene,id);
    } else apiMethod(game,'getActorSummary')(hit.id);
  }
  return freezeResult(result);
}
