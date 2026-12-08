const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const api = require('../../assets/js/poke-api');

test('Malformed favorites or blocked storage leave the application ready to boot', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../assets/js/main.js'), 'utf8');
  for (const getItem of [() => '{', () => 'null', () => { throw new Error('Permission denied'); }]) {
    const context = { localStorage: { getItem }, pokeApi: api, module: { exports: {} } };
    vm.runInNewContext(source, context);
    assert.equal(typeof context.module.exports.loadPokemonItems, 'function');
    assert.deepEqual(Array.from(context.module.exports.getFavorites()), []);
  }
});

test('A partial catalog page keeps resolved details and tracks pagination across the missing entry', async context => {
  context.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ results: [{ id: 1 }, { id: 2 }] })));
  context.mock.method(api, 'getPokemonDetail', async entry => {
    if (entry.id === 2) throw new Error('Unavailable');
    return { number: entry.id };
  });
  const page = await api.getPokemons(0, 2);
  assert.deepEqual(page, [{ number: 1 }]);
  assert.equal(page.pageLength, 2);
  assert.deepEqual(page.failed, [{ id: 2 }]);
});

test('Evolution results retain sibling branches and their parent', async context => {
  const stage = (id, name, evolves_to = []) => ({ species: { name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` }, evolves_to });
  context.mock.method(globalThis, 'fetch', async url => new Response(JSON.stringify(url.includes('evolution-chain/')
    ? { chain: stage(133, 'eevee', [stage(134, 'vaporeon'), stage(135, 'jolteon')]) }
    : { evolution_chain: { url: 'https://pokeapi.co/api/v2/evolution-chain/67/' } })));
  const chain = await api.getPokemonEvolutionChain('https://pokeapi.co/api/v2/pokemon-species/133/');
  assert.deepEqual(chain.map(({ id, parentId }) => [id, parentId]), [[133, null], [134, 133], [135, 133]]);
});
