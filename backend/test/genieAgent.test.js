import test from 'node:test';
import assert from 'node:assert/strict';
import { createDishSelectionGuard, parseDishRequest, validateDishSelection } from '../src/agent/genieAgent.js';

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
