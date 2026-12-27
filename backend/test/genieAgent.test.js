import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDishSelectionGuard,
  isAlternativeRequest,
  parseDishRequest,
  runBuiltinAgent,
  validateDishSelection
} from '../src/agent/genieAgent.js';

const user = { id: 'test-user', city: 'Pune', diet: 'veg', allergens: [] };
const puneRestaurant = { id: 'R-PUNE', name: 'Test Kitchen', city: 'Pune', isOpen: true };

test('parses veg biryani, Pune and the ₹300 ceiling as constraints', () => {
  const request = parseDishRequest('I want a veg biryani under ₹300 in Pune.', user);
  assert.deepEqual(request.dishTerms, ['biryani']);
  assert.equal(request.wantsVeg, true);
  assert.equal(request.requestedCity, 'Pune');
  assert.equal(request.budget, 300);
});

test('rejects Gulab Jamun as a substitute for veg biryani', () => {
  const request = parseDishRequest('I want a veg biryani under ₹300 in Pune.', user);
  const problem = validateDishSelection({
    dish: { id: 'D-SWEET', name: 'Gulab Jamun', vegType: 'veg', price: 151, safeForUser: true },
    restaurant: puneRestaurant,
    user,
    request
  });
  assert.match(problem, /does not match the requested biryani/i);
});

test('accepts a matching vegetarian biryani within city and budget', () => {
  const request = parseDishRequest('I want a veg biryani under ₹300 in Pune.', user);
  const problem = validateDishSelection({
    dish: { id: 'D-BIRYANI', name: 'Veg Dum Biryani', vegType: 'veg', price: 228, safeForUser: true },
    restaurant: puneRestaurant,
    user,
    request
  });
  assert.equal(problem, null);
});

test('matches a requested dessert category to known dessert dishes', () => {
  const request = parseDishRequest('a dessert under 150 in Pune', user);
  assert.deepEqual(request.dishTerms, ['dessert']);
  assert.equal(validateDishSelection({
    dish: { name: 'Gulab Jamun', vegType: 'veg', price: 120, safeForUser: true },
    restaurant: puneRestaurant,
    user,
    request
  }), null);
});

test('rejects dish mismatches, non-veg items, wrong city and over-budget items', () => {
  const request = parseDishRequest('I want a veg biryani under ₹300 in Pune.', user);
  const check = (dish, restaurant = puneRestaurant) => validateDishSelection({ dish, restaurant, user, request });
  assert.match(check({ name: 'Veg Pizza', vegType: 'veg', price: 200 }), /does not match/i);
  assert.match(check({ name: 'Chicken Biryani', vegType: 'nonveg', price: 200 }), /does not match|not vegetarian/i);
  assert.match(check({ name: 'Veg Biryani', vegType: 'veg', price: 200 }, { ...puneRestaurant, city: 'Mumbai' }), /not in Pune/i);
  assert.match(check({ name: 'Veg Biryani', vegType: 'veg', price: 301 }), /exceeds your stated budget/i);
});

test('preserves profile and explicitly requested allergen exclusions', () => {
  const profileWithNutAllergy = { ...user, allergens: ['tree_nuts'] };
  const profileRequest = parseDishRequest('I want a veg biryani in Pune.', profileWithNutAllergy);
  const dish = { name: 'Veg Biryani', vegType: 'veg', price: 220, allergens: ['tree_nut'] };
  assert.match(validateDishSelection({ dish, restaurant: puneRestaurant, user: profileWithNutAllergy, request: profileRequest }), /contains tree_nut/i);

  const explicitRequest = parseDishRequest('I want a veg biryani without peanuts in Pune.', user);
  assert.match(validateDishSelection({
    dish: { ...dish, allergens: ['peanut'] }, restaurant: puneRestaurant, user, request: explicitRequest
  }), /contains peanut/i);
});

test('blocks add_to_cart and preview_order for an unrelated menu dish', async () => {
  const realCalls = [];
  const fakeMcp = {
    listTools: async () => [],
    callTool: async (name, args) => {
      realCalls.push({ name, args });
      if (name === 'get_menu') return {
        isError: false,
        data: {
          restaurant: puneRestaurant,
          dishes: [{ id: 'D-SWEET', name: 'Gulab Jamun', vegType: 'veg', price: 151, safeForUser: true }]
        }
      };
      return { isError: false, data: { confirmationId: 'should-not-exist' } };
    }
  };
  const guard = createDishSelectionGuard(fakeMcp, 'I want a veg biryani under ₹300 in Pune.', user);
  await guard.mcp.callTool('get_menu', { restaurantId: puneRestaurant.id });
  const add = await guard.mcp.callTool('add_to_cart', { dishId: 'D-SWEET', quantity: 1 });
  const preview = await guard.mcp.callTool('preview_order', {});

  assert.equal(add.isError, true);
  assert.equal(preview.isError, true);
  assert.equal(realCalls.some(call => call.name === 'add_to_cart'), false);
  assert.equal(realCalls.some(call => call.name === 'preview_order'), false);
  assert.match(guard.selectionFailure, /does not match/i);
});

test('blocks preview_order when no verified matching dish was added', async () => {
  const realCalls = [];
  const guard = createDishSelectionGuard({
    listTools: async () => [],
    callTool: async name => { realCalls.push(name); return { isError: false, data: {} }; }
  }, 'I want a veg biryani under ₹300 in Pune.', user);

  const preview = await guard.mcp.callTool('preview_order', {});
  assert.equal(preview.isError, true);
  assert.deepEqual(realCalls, []);
  assert.match(guard.selectionFailure, /not verified/i);
});

test('recognizes the supported alternative-request phrases without dish-name terms', () => {
  for (const phrase of [
    'suggest alternatives',
    'show alternatives',
    'recommend something else',
    'anything similar',
    'other veg options'
  ]) {
    assert.equal(isAlternativeRequest(phrase), true, phrase);
    assert.deepEqual(parseDishRequest(phrase, user).dishTerms, [], phrase);
  }
});

test('preserves the unmatched biryani request and lists safe alternatives without cart or preview calls', async () => {
  const session = {
    history: [],
    pendingConfirmationId: null,
    pendingExpiresAt: null,
    pendingPreview: null,
    pendingHighValue: false,
    lastSuggestedDishes: [],
    lastUnmatchedRequest: null,
    lastRestaurant: null
  };
  const calls = [];
  const restaurant = { id: 'R-PUNE', name: 'Test Kitchen', city: 'Pune', isOpen: true, cuisine: 'Indian' };
  const mcp = {
    async callTool(name, args) {
      calls.push({ name, args });
      if (name === 'search_restaurants') return { isError: false, data: { restaurants: [restaurant] } };
      if (name === 'get_menu') return {
        isError: false,
        data: {
          restaurant,
          dishes: [
            { id: 'D-SWEET', name: 'Gulab Jamun', vegType: 'veg', price: 151, rating: 4.8, allergens: [], safeForUser: true },
            { id: 'D-ALOO', name: 'Aloo Paratha', vegType: 'veg', price: 180, rating: 4.5, allergens: [], safeForUser: true },
            { id: 'D-PANEER', name: 'Paneer Roll', vegType: 'veg', price: 220, rating: 4.2, allergens: [], safeForUser: true }
          ]
        }
      };
      throw new Error(`Unexpected MCP call ${name}`);
    }
  };

  const firstCalls = [];
  const first = await runBuiltinAgent({
    message: 'I want a veg biryani under ₹300 in Pune.', user, mcp, session, toolCalls: firstCalls
  });
  assert.match(first.reply, /couldn't find a matching dish/i);
  assert.equal(firstCalls.some(call => ['add_to_cart', 'preview_order'].includes(call.tool)), false);
  assert.equal(session.lastUnmatchedRequest.dishTerms.includes('biryani'), true);

  calls.length = 0;
  const followupCalls = [];
  const followup = await runBuiltinAgent({
    message: 'Suggest veg alternatives under ₹300 in Pune.', user, mcp, session, toolCalls: followupCalls
  });

  assert.match(followup.reply, /Aloo Paratha/);
  assert.match(followup.reply, /Paneer Roll/);
  assert.match(followup.reply, /Test Kitchen/);
  assert.match(followup.reply, /₹180/);
  assert.match(followup.reply, /under ₹300/);
  assert.deepEqual(followup.alternatives.map(option => option.dishName), ['Gulab Jamun', 'Aloo Paratha', 'Paneer Roll']);
  assert.equal(followup.alternatives.every(option => option.price < 300), true);
  assert.equal(followupCalls.some(call => ['add_to_cart', 'preview_order'].includes(call.tool)), false);
  assert.equal(calls.some(call => ['add_to_cart', 'preview_order'].includes(call.name)), false);
  assert.equal(calls[0].args.city, 'Pune');
  assert.equal(calls[0].args.veg, true);
  assert.equal(calls[0].args.maxPrice, 300);
});
