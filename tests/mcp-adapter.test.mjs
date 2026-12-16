import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { routePf1 } from '../integrations/foundry-mcp-bridge/adapter.mjs';
import { inspectQueries, patchQueries, verifyManifest } from '../integrations/foundry-mcp-bridge/install.mjs';

const actorId = 'ada';
const sceneId = 'lair';
const tokenUuid = id => `Scene.${sceneId}.Token.${id}`;
const spell = Object.freeze({ id: 'embedded', name: 'Grease', type: 'spell', contentId: 'grease-spell',
  aliases: Object.freeze(['油腻术']), description: '<p>Slippery terrain</p>', level: 1 });
const gem = Object.freeze({ id: 'gem', name: 'Obsidian', type: 'gear', contentId: '', aliases: [],
  description: '', quantity: 0, equipped: false });
const apgSource = Object.freeze({
  sourceBook: Object.freeze({ id: 'apg', en: 'Advanced Player’s Guide', cn: '进阶玩家指南' }),
  sourcePack: 'pf1-reborn-core', sourcePage: '123',
});
const summary = Object.freeze({
  id: actorId, type: 'character', name: 'Ada', level: 0,
  hp: Object.freeze({ value: 0, max: 12, temp: 3 }), ac: Object.freeze({ normal: 16, touch: 14, flat: 12 }),
  items: Object.freeze([spell, gem]), conditions: Object.freeze(['prone']),
  saves: Object.freeze({ fort: 2, ref: 0, will: 3 }),
});

function fixture() {
  const toggles = { enabled: true, allowWriteOperations: true };
  const token = (id, name, extra = {}) => ({ id, name, actorId, hidden: false, object:{isVisible:true}, ...extra });
  const scene = { id: sceneId, tokens: [
    token('caster', 'Clone'), token('goblin', 'Goblin'),
    token('secret', 'Secret', { hidden: true }), token('occluded', 'Occluded', { object: { isVisible: false } }),
  ] };
  const api = {
    getActorSummary: vi.fn(() => summary),
    getTokenSummary: vi.fn((_scene, tokenId) => ({ ...summary, id: tokenId, name: 'Clone',
      hp: { value: 4, max: 12, temp: 0 }, spellbook: { slots: [{ book: 'cleric', level: 2, remaining: 1 }] } })),
    getSpellbookSummary: vi.fn(() => ({ slots: [{ book: 'wizard', level: 0, capacity: 1, atWill: true }] })),
    searchCatalog: vi.fn(async () => []),
    requestItemUse: vi.fn(async () => ({ status: 'pending', requestId: 'queue-id' })),
  };
  const game = {
    user:{isGM:true},
    packs:{get:()=>({visible:true,testUserPermission:()=>true,index:{has:()=>true}})},
    actors: { contents: [{ id: actorId, name: 'Ada',visible:true,testUserPermission:()=>true, get system() { throw new Error('raw read'); } }] },
    system: { id: 'pf1-reborn', api: { v1: api } },
    scenes: { active: scene, get: id => id === scene.id ? scene : undefined },
    settings: { get: vi.fn((_module, key) => toggles[key]) },
  };
  const access = { auditLog: vi.fn() };
  return { api, game, scene, toggles, access, route: (route, data) => routePf1(game, access, route, data) };
}

describe('bridge payloads for character tools', () => {
  it('keeps upgraded defense and manual effects in both entity and character projections', async()=>{
    const {route,api}=fixture();
    const facts={defense:7,dexCap:3,penalty:3,price:135000,manual:true};
    api.getActorSummary.mockReturnValue({...summary,items:[{...gem,subtype:'armor',...facts}]});
    const result=await route('getCharacterEntity',{characterIdentifier:actorId,entityIdentifier:gem.id});
    expect(result.entity.system).toMatchObject(facts);
    for (const value of [result,result.entity,result.entity.system,result.entity.system.description])
      expect(Object.isFrozen(value)).toBe(true);
    expect((await route('getCharacterInfo',{characterId:actorId})).items[0].system).toMatchObject(facts);
  });
  it('requires current GM rights and never returns a stale catalog after the bridge was disabled', async()=>{
    const {game,route,api,toggles}=fixture();
    game.user.isGM=false;
    await expect(route('getCharacterInfo',{characterId:actorId})).rejects.toThrow('disabled');
    expect(api.getActorSummary).not.toHaveBeenCalled();
    game.user.isGM=true;
    api.searchCatalog.mockImplementation(async()=>{toggles.enabled=false;return []});
    await expect(route('searchCompendium',{query:'haste'})).rejects.toThrow('disabled');
  });
  it('returns the full summary only through the read-only virtual entity',async()=>{
    const {route}=fixture();
    const data=await route('getCharacterEntity',{characterIdentifier:actorId,entityIdentifier:'pf1-reborn:summary'});
    expect(data.entity.system.pf1Reborn).toEqual(summary);
  });
  it('projects HP/AC/level into the Node consumer fields without reading actor data or using a base actor for tokens', async () => {
    const { api, route } = fixture();
    const data = await route('getCharacterInfo', { characterName: ' aDA ' });
    expect(api.getActorSummary).toHaveBeenCalledWith(actorId);
    expect(data).toMatchObject({
      id: actorId, system: { level: 0, attributes: { hp: { value: 0, max: 12, temp: 3 },
        ac: { value: 16, touch: 14, flat: 12 } }, saves: { ref: { value: 0 } } },
      items: [{ id: 'embedded', system: { level: 1 } }, { id: 'gem', system: { equipped: false, quantity: 0 } }],
      effects: [{ id: 'condition:prone', disabled: false }],
      spellcasting: [{ name: 'wizard', slots: { 0: { atWill: true } } }],
    });
    const token = await route('getCharacterInfo', { characterId: tokenUuid('caster') });
    expect(api.getTokenSummary).toHaveBeenCalledWith(sceneId, 'caster');
    expect(token).toMatchObject({ id: tokenUuid('caster'), system: { attributes: { hp: { value: 4 } } } });
    expect(token.spellcasting).toEqual([{ name: 'cleric', type: 'spellcasting', slots: { 2: { remaining: 1 } } }]);
    expect(api.getActorSummary).toHaveBeenCalledTimes(1);
    expect(api.getSpellbookSummary).toHaveBeenCalledTimes(1);
  });

  it('preserves actor, token and embedded-item governance in the read-only character payloads', async () => {
    const { api, route } = fixture();
    const actorSource = { ...apgSource, contentId: 'adept', availability: 'allowed', reason: '' };
    const tokenSource = { availability: 'book_disabled', reason: 'Source disabled', missingSource: true };
    const itemSource = { ...apgSource, contentId: spell.contentId, availability: 'banned', reason: 'World ban' };
    const items = [{ ...spell, ...itemSource }, gem];
    api.getActorSummary.mockReturnValue({ ...summary, ...actorSource, items });
    const tokenSummary = api.getTokenSummary.getMockImplementation();
    api.getTokenSummary.mockImplementation((...args) => ({ ...tokenSummary(...args), ...tokenSource, items }));

    const character = await route('getCharacterInfo', { characterId: actorId });
    expect(character).toMatchObject({ ...actorSource, items: [{ ...itemSource, system: itemSource }, { id: gem.id }] });
    expect(character.items[1]).not.toHaveProperty('availability');
    const characterIdentifier = tokenUuid('caster');
    const token = await route('getCharacterInfo', { characterId: characterIdentifier });
    expect(token).toMatchObject({ ...tokenSource, items: [itemSource, { id: gem.id }] });
    expect(token).not.toHaveProperty('sourceBook');
    expect(api.getActorSummary).toHaveBeenCalledExactlyOnceWith(actorId);
    expect(api.getTokenSummary).toHaveBeenCalledExactlyOnceWith(sceneId, 'caster');

    const detail = entityIdentifier => route('getCharacterEntity', { characterIdentifier, entityIdentifier });
    const entity = await detail(spell.id);
    expect(entity.entity).toMatchObject({ ...itemSource, system: itemSource });
    const virtual = await detail('pf1-reborn:summary');
    expect(virtual.entity.system.pf1Reborn).toMatchObject({ ...tokenSource, items: [itemSource, gem] });
    const search = await route('searchCharacterItems', { characterIdentifier, type: 'spell' });
    expect(search.matches).toMatchObject([itemSource]);
    for (const value of [character, character.items[0], character.items[0].sourceBook, token,
      entity.entity.system.sourceBook, virtual.entity.system.pf1Reborn.items[0], search.matches[0]]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
  });

  it('matches exact identities only and fails closed on ambiguous or missing public methods', async () => {
    const { game, api, route } = fixture();
    game.actors.contents.push({ id: 'other', name: 'ADA',visible:true,testUserPermission:()=>true });
    await expect(route('getCharacterInfo', { characterName: 'Ada' })).rejects.toThrow('ambiguous');
    await expect(route('getCharacterInfo', { characterName: 'Ad' })).rejects.toThrow('not found');
    await expect(route('getCharacterInfo', { characterName: 'Ada', characterId: 'ada' })).rejects.toThrow('one character');
    await expect(route('getCharacterInfo', { characterName: 'Scene.a.Token.b.extra' })).rejects.toThrow('invalid token UUID');
    delete api.getTokenSummary;
    await expect(route('getCharacterInfo', { characterName: tokenUuid('caster') })).rejects.toThrow('getTokenSummary');
    expect(api.getActorSummary).not.toHaveBeenCalled();
    await expect(route('getCharacterInfo', { characterId: actorId })).resolves.toMatchObject({ id: actorId });
  });

  it('searches published aliases, descriptions, and conditions and serves the entity envelope', async () => {
    const { api, access, route } = fixture();
    const search = (query, extra = {}) => route('searchCharacterItems', { characterIdentifier: tokenUuid('caster'), query, ...extra });
    await expect(search('油腻')).resolves.toMatchObject({ characterId: tokenUuid('caster'), matches: [spell], totalMatches: 1 });
    await expect(search('slippery', { type: 'spell', limit: 1 })).resolves.toMatchObject({ matches: [spell] });
    await expect(search('PrOnE', { type: 'effect' })).resolves.toMatchObject({ matches: [{ id: 'condition:prone' }] });
    await expect(search('', { category: 'prepared' })).rejects.toThrow('unsupported item category');
    expect(access.auditLog.mock.invocationCallOrder[0]).toBeLessThan(api.getTokenSummary.mock.invocationCallOrder[0]);
    const entity = entityIdentifier => route('getCharacterEntity', { characterIdentifier: actorId, entityIdentifier });
    await expect(entity('grease-spell')).resolves.toMatchObject({
      success: true, entityType: 'item', entity: { system: { description: { value: spell.description }, level: 1 } },
    });
    await expect(entity('condition:prone')).resolves.toMatchObject({ entityType: 'effect', entity: { scope: 'actor' } });
    api.getActorSummary.mockReturnValue({ ...summary, items: [spell, { ...spell, id: 'second' }] });
    await expect(entity('油腻术')).rejects.toThrow('ambiguous');
    await expect(entity('embedded')).resolves.toMatchObject({ entity: { id: 'embedded' } });
  });
});

describe('bridge catalog tools', () => {
  it('routes gear subtypes through a single filtered catalog read before the result limit', async () => {
    const { route, api } = fixture();
    const query = q => route('searchCompendium', { query:q, packType:'Item' });
    await query('gear:magic cloak');
    expect(api.searchCatalog).toHaveBeenCalledExactlyOnceWith('cloak',
      {source:'pack',limit:50,type:'gear',subtype:'magic'});
    await expect(query('gear:magic wizard:3')).rejects.toThrow('conflicting type');
    await expect(query('gear:unknown')).rejects.toThrow('unsupported gear subtype');
    expect(api.searchCatalog).toHaveBeenCalledTimes(1);
  });
  it('queries the entire Item family in one pass before limiting and leaves type unset by default', async () => {
    const { route, api } = fixture();
    await route('searchCompendium', { query: 'elf', packType: 'Item' });
    expect(api.searchCatalog).toHaveBeenCalledExactlyOnceWith('elf',{source:'pack',limit:50,packType:'Item'});
    await route('searchCompendium', { query: 'elf' });
    expect(api.searchCatalog).toHaveBeenLastCalledWith('elf', { source: 'pack', limit: 50 });
  });

  it('passes shorthand and named spell filters as true API criteria, preserving level zero', async () => {
    const { route, api } = fixture();
    const search = query => route('searchCompendium', { query, packType: 'Item' });
    const hit = { id: 'one', uuid: 'Compendium.reborn.spells.Item.one', pack: 'reborn.spells',
      name: 'Light', type: 'spell', source: 'pack', level: 0, contentId: 'light', description: 'Light source' };
    api.searchCatalog.mockResolvedValue(Object.freeze([Object.freeze(hit)]));
    const matches=await search('wizard:3');
    expect(matches).toMatchObject([{ ...hit, system: { level: 0, description: { value: 'Light source' } } }]);
    for (const value of [matches,matches[0],matches[0].system,matches[0].system.description])
      expect(Object.isFrozen(value)).toBe(true);
    expect(api.searchCatalog).toHaveBeenLastCalledWith('', { book: 'wizard', level: 3, type: 'spell', source: 'pack', limit: 50 });
    await search('book:Wizard level:0 light');
    expect(api.searchCatalog).toHaveBeenLastCalledWith('light', { book: 'wizard', level: 0, type: 'spell', source: 'pack', limit: 50 });
    await expect(search('wizard:3 level:2')).rejects.toThrow('conflicting level');
    await expect(search('book: level:2')).rejects.toThrow('invalid spell query');
    await expect(route('searchCompendium', { query: 'wizard:3', packType: 'Actor' })).rejects.toThrow('conflicting compendium');
    await expect(route('searchCompendium', { query: 'fireball', filters: { rarity: 'rare' } })).rejects.toThrow('unsupported field');
    expect(api.searchCatalog).toHaveBeenCalledTimes(2);
  });

  it('passes normalized source-only criteria in one catalog call and preserves governance on hits', async () => {
    const { route, api } = fixture();
    const filters = { sourceBook: 'apg', sourcePack: 'pf1-reborn-core' };
    const hit = { id: 'shield', uuid: 'Compendium.reborn.gear.Item.shield', pack: 'reborn.gear',
      name: 'Shield', type: 'gear', source: 'pack', ...apgSource, contentId: 'shield',
      availability: 'book_disabled', reason: 'Source disabled', missingSource: false };
    api.searchCatalog.mockResolvedValue([hit]);
    const entries = await route('searchCompendium', { query: 'sourceBook:APG sourcePack:PF1-Reborn-Core', packType: 'Item' });
    expect(api.searchCatalog).toHaveBeenCalledExactlyOnceWith('', { ...filters, source: 'pack', packType: 'Item', limit: 50 });
    expect(entries).toMatchObject([hit]);
    expect(entries[0].system.description.value).toContain('[availability=book_disabled; reason=Source disabled]');
    expect(Object.isFrozen(entries[0].sourceBook)).toBe(true);

    await route('searchCompendium', { filters: { sourceBook: ' APG ', sourcePack: 'PF1-Reborn-Core', limit: 3 } });
    expect(api.searchCatalog).toHaveBeenLastCalledWith('', { ...filters, source: 'pack', limit: 3 });
    expect(api.searchCatalog).toHaveBeenCalledTimes(2);
  });

  it('keeps source filters independent of spellbooks and rejects malformed or conflicting filters', async () => {
    const { route, api } = fixture();
    const search = (query, filters) => route('searchCompendium', { query, filters });
    await search('book:Wizard sourceBook:APG level:0 light sourcePack:pf1-reborn-core', { sourceBook: 'apg' });
    expect(api.searchCatalog).toHaveBeenCalledExactlyOnceWith('light', {
      sourceBook: 'apg', sourcePack: 'pf1-reborn-core', book: 'wizard', level: 0, type: 'spell', source: 'pack', limit: 50,
    });
    await expect(search('sourceBook:')).rejects.toThrow('invalid sourceBook');
    await expect(search('sourcePack:pf1/reborn')).rejects.toThrow('invalid sourcePack');
    await expect(search('sourceBook:123')).rejects.toThrow('invalid sourceBook');
    await expect(search('shield', { sourceBook: 10 })).rejects.toThrow('invalid sourceBook');
    await expect(search('sourceBook:apg sourceBook:crb')).rejects.toThrow('conflicting sourceBook');
    await expect(search('sourcePack:pf1-reborn-core', { sourcePack: 'another-pack' })).rejects.toThrow('conflicting sourcePack');
    await expect(search('')).rejects.toThrow('invalid query');
    expect(api.searchCatalog).toHaveBeenCalledTimes(1);
  });

  it('queries world, token and pack NPCs, preserves criteria and suppresses non-visible token hits', async () => {
    const { route, api } = fixture();
    const hit = (source, id, uuid) => Object.freeze({
      id, source, type: 'npc', name: id, uuid, size: 'small', creatureType: 'humanoid', challengeRating: 0.5,
      hasSpells: false, traits: ['goblinoid'], ...(source === 'pack' ? { pack: 'reborn.npcs' } : {}),
      ...apgSource, availability: 'allowed', reason: '',
    });
    api.searchCatalog.mockImplementation(async (_query, { source }) => Object.freeze(
      source === 'token' ? ['goblin', 'secret', 'occluded', 'missing'].map(id => hit(source, id, tokenUuid(id))) :
        [hit(source, source, source === 'world' ? 'Actor.world' : 'Compendium.reborn.npcs.Actor.pack')],
    ));
    const filters = { sourceBook: 'APG', sourcePack: 'pf1-reborn-core',
      challengeRating: { min: 0, max: 1 }, hasSpells: false, traits: ['Goblinoid'], size: 'small' };
    const result = await route('listCreaturesByCriteria', filters);
    for (const source of ['world', 'token', 'pack']) {
      expect(api.searchCatalog).toHaveBeenCalledWith('', {
        ...filters, sourceBook: 'apg', traits: ['goblinoid'], type: 'npc', source, limit: 100,
      });
    }
    expect(api.searchCatalog).toHaveBeenCalledTimes(3);
    expect(result.creatures.map(({ id }) => id)).toEqual([tokenUuid('goblin'), 'pack', 'world']);
    expect(result.searchSummary).toMatchObject({ packsSearched: 1, totalCreaturesFound: 3,
      pf1Reborn: [{ id: tokenUuid('goblin'), challengeRating: 0.5, hasSpells: false,
        ...apgSource, availability: 'allowed', reason: '' }, {}, {}] });
    await expect(route('listCreaturesByCriteria', { challengeRating: { min: 2, max: 1 } })).rejects.toThrow('invalid challenge');
    api.searchCatalog.mockRejectedValue(new Error('catalog unavailable'));
    await expect(route('listCreaturesByCriteria', { source: 'token' })).rejects.toThrow('catalog unavailable');
  });
});

describe('item use queues only a GM request', () => {
  const request = { actorIdentifier: tokenUuid('caster'), itemIdentifier: '油腻术',
    options: { consume: true, skipDialog: true }, targets: ['self', tokenUuid('goblin')] };

  it('audits before resolving and queuing, uses canonical item and target IDs, and reports pending', async () => {
    const { api, access, route } = fixture();
    const result = await route('useItem', request);
    expect(access.auditLog.mock.invocationCallOrder[0]).toBeLessThan(api.getTokenSummary.mock.invocationCallOrder[0]);
    expect(api.requestItemUse).toHaveBeenCalledExactlyOnceWith(tokenUuid('caster'), 'embedded', ['caster', 'goblin']);
    expect(access.auditLog).toHaveBeenLastCalledWith('useItem', expect.objectContaining({ requestId: 'queue-id' }), 'success');
    expect(result).toMatchObject({ success: true, status: 'pending', requestId: 'queue-id', requiresGMInteraction: true });
  });

  it('does not queue after disabled switches, rejected audit, or invalid/ambiguous targets', async () => {
    const { toggles, api, route, scene, access } = fixture();
    toggles.enabled = false;
    await expect(route('useItem', request)).rejects.toThrow('bridge is disabled');
    toggles.enabled = true;
    toggles.allowWriteOperations = false;
    await expect(route('useItem', request)).rejects.toThrow('write operations are disabled');
    expect(api.getTokenSummary).not.toHaveBeenCalled();
    expect(access.auditLog).not.toHaveBeenCalled();
    toggles.allowWriteOperations = true;
    access.auditLog.mockRejectedValueOnce(new Error('audit failed'));
    await expect(route('useItem', request)).rejects.toThrow('audit failed');
    scene.tokens.push({ id: 'other', name: 'Goblin', hidden: false,object:{isVisible:true} });
    await expect(route('useItem', { ...request, targets: ['Goblin'] })).rejects.toThrow('ambiguous target');
    await expect(route('useItem', { ...request, targets: ['secret'] })).rejects.toThrow('target not found');
    await expect(route('useItem', { ...request, targets: ['self', 'caster'] })).rejects.toThrow('duplicate targets');
    await expect(route('useItem', { ...request, options: { spellLevel: 3 } })).rejects.toThrow('unsupported item use options');
    expect(api.requestItemUse).not.toHaveBeenCalled();
  });

  it('reports an invalid or rejected system response as a failure, never as an applied item', async () => {
    const { api, access, route } = fixture();
    api.requestItemUse.mockResolvedValue({ status: 'applied', requestId: 'invalid' });
    await expect(route('useItem', request)).rejects.toThrow('did not return a pending GM request');
    expect(access.auditLog).toHaveBeenLastCalledWith('useItem', expect.objectContaining({ itemId: 'embedded' }),
      'failure', expect.any(String));
    delete api.requestItemUse;
    await expect(route('useItem', request)).rejects.toThrow('requestItemUse is unavailable');
  });

  it('propagates governance rejection from the existing system request guard', async () => {
    const { api, access, route } = fixture();
    const tokenSummary = api.getTokenSummary.getMockImplementation();
    api.getTokenSummary.mockImplementation((...args) => ({
      ...tokenSummary(...args), items: [{ ...spell, availability: 'banned', reason: 'World ban' }],
    }));
    api.requestItemUse.mockRejectedValue(new Error('World ban'));
    await expect(route('useItem', request)).rejects.toThrow('World ban');
    expect(api.requestItemUse).toHaveBeenCalledExactlyOnceWith(tokenUuid('caster'), spell.id, ['caster', 'goblin']);
    expect(access.auditLog).toHaveBeenLastCalledWith('useItem', expect.objectContaining({ itemId: spell.id }),
      'failure', 'World ban');
  });
});

describe('pinned installer state machine', () => {
  const anchors = [
    'return await this.dataAccess.getCharacterInfo(identifier);',
    'return await this.dataAccess.getCharacterEntity(data);',
    'return await this.dataAccess.searchCompendium(data.query, data.packType, data.filters);',
    'const result = await this.dataAccess.listCreaturesByCriteria(data);',
    'return await this.dataAccess.useItem({',
    'return await this.dataAccess.searchCharacterItems({',
  ];
  const source = anchors.map(line => `            ${line}\n`).join('');
  const original = Buffer.from(source);
  const digest = createHash('sha256').update(original).digest('hex');
  const asset = Buffer.from('adapter asset');
  const inspect = (live, backup, adapter) => inspectQueries(live, backup, adapter, asset, digest);

  it('requires the known module and one precise anchor per route; retains original branches', () => {
    expect(() => verifyManifest({ id: 'foundry-mcp-bridge', version: '0.8.5', esmodules: ['dist/main.js'] })).toThrow('0.8.4');
    expect(() => patchQueries(source + source)).toThrow('unexpected query signature');
    const patched = patchQueries(source);
    expect(patched.match(/game.system\?\.id === 'pf1-reborn'/gu)).toHaveLength(6);
    for (const line of anchors.filter(line => !line.startsWith('const result'))) expect(patched).toContain(line);
    expect(patched).toContain(': await this.dataAccess.listCreaturesByCriteria(data);');
  });

  it('offers an upgrade only for the pinned previous adapter with a verified query backup', () => {
    const prior = Buffer.from('previous adapter asset');
    const previousHash = createHash('sha256').update(prior).digest('hex');
    const { patched } = inspect(original);
    const check = (backup, data) => inspectQueries(patched, backup, data, asset, digest, [previousHash]);
    expect(check(original, prior)).toMatchObject({upgrade:true, status:'upgrade available'});
    expect(check(original, asset)).toMatchObject({upgrade:false, status:'installed'});
    expect(() => check(undefined, prior)).toThrow('no verified original backup');
    expect(() => check(original, Buffer.concat([prior, Buffer.from('!')]))).toThrow('adapter bytes differ');
  });

  it('accepts repeat installs and recoverable interruptions, rejects changed targets or backups', () => {
    const fresh = inspect(original);
    expect(fresh.status).toBe('pristine');
    expect(inspect(fresh.patched, original, asset).status).toBe('installed');
    expect(inspect(fresh.patched, original).status).toBe('patched queries missing adapter');
    expect(inspect(original, original, asset).status).toBe('original queries with staged adapter');
    expect(() => inspect(fresh.patched)).toThrow('no verified original backup');
    expect(() => inspect(fresh.patched, asset)).toThrow('backup checksum mismatch');
    expect(() => inspect(asset, original, asset)).toThrow('not the pinned original or exact patch');
    expect(() => inspect(original, original, Buffer.from('unexpected'))).toThrow('adapter bytes differ');
  });
});
