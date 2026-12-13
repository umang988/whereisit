import { checkContent } from './content-checks';

const title = (value: string) => checkContent([{ path: 'title', value }]);

describe('checkContent: profanity blocks a post (ASK-04)', () => {
  it.each([
    'Need a fucking plumber now',
    'This shit landlord wont fix the tap',
    'Any honest movers? last ones were bastards',
    'Motherfucker scammed me, need a lawyer',
    'Which chutiya parks here every day',
    'Behenchod traffic, need a cab',
    'bhosdike neighbour',
    'Need a f*cking... no: FUCKING plumber',
    '5h1t service from the last one',
    'shiiiiit, my geyser burst',
    'a55hole electrician',
    'ये चूतिया दुकान वाला',
  ])('blocks %j', (text) => {
    expect(title(text).blocked).toEqual(['title']);
  });

  it.each([
    'Shitole Nagar tailor needed',
    'Where can I buy shiitake mushrooms?',
    'Assistant for a class in Scunthorpe style',
    'Dog grooming for my kutta, he is a good boy',
    'Ullu ka pattha? No, I mean a vet for my owl',
    'Need a cocktail bartender for a party',
    'Flame retardant curtains for a 2BHK',
    'Analyst needed to check my bank statement',
    'Hindi tutor, Sharma ji ke yahan',
    'बेकरी कहाँ है',
  ])('allows %j', (text) => {
    expect(title(text).blocked).toEqual([]);
  });

  it('names each field with profanity', () => {
    const result = checkContent([
      { path: 'title', value: 'Good tailor near Baner' },
      { path: 'body', value: 'The last one was a total bitch about it' },
    ]);
    expect(result.blocked).toEqual(['body']);
  });

  it('skips empty fields', () => {
    expect(checkContent([{ path: 'body', value: null }, { path: 'title', value: '' }])).toEqual({
      blocked: [],
      flags: [],
    });
  });
});

describe('checkContent: contact details are flagged for review (ASK-04)', () => {
  it.each([
    ['Call me on 98765 43210', ['phone_number']],
    ['WhatsApp +91-98765-43210 for details', ['phone_number']],
    ['Office landline (020) 2567 8901', ['phone_number']],
    ['Number ९८७६५४३२१०', ['phone_number']],
    ['See https://example.com/tailors', ['link']],
    ['Try www.justdial.com', ['link']],
    ['Message me at wa.me/919876543210', ['phone_number', 'link']],
    ['Their page: lakshmitailors.in', ['link']],
    ['Mail me at asha.rao+help@gmail.com', ['email']],
    ['Email asha@example.com or visit asha.in', ['link', 'email']],
  ])('flags %j', (text, flags) => {
    expect(title(text)).toEqual({ blocked: [], flags });
  });

  it.each([
    'Budget 15000 to 20000 for a 2BHK deep clean',
    'Flat 1203, Sector 21, pin 411045',
    'Need it by 25.12.2026 please',
    'Rs 10,000-15,000 per month for a cook',
    'Dr. Rao or Dr.Patil in Baner?',
    'Reached Baner.In the evening it closes',
    'AC service at 9 a.m. e.g. tomorrow',
  ])('does not flag %j', (text) => {
    expect(title(text).flags).toEqual([]);
  });
});
