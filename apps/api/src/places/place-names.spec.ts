import { isSimilarName, nameSimilarity, SEARCH_MATCH_THRESHOLD, searchScore } from './place-names';

describe('isSimilarName', () => {
  it.each([
    ['Lakshmi Tailors', 'Laxmi Tailors'],
    ['Lakshmi Tailors', 'Laxmi Tailoring Shop'],
    ['Lakshmi Tailors', 'lakshmi tailors'],
    ['Shree Ganesh Kirana', 'Ganesh General Stores'],
    ['Sri Ganesha Provisions', 'Shri Ganesh Kirana'],
    ["Raju's Salon", 'Raju Salon'],
    ['Dr. Mehta’s Clinic', 'Mehta Clinic'],
    ['Sai Medical', 'Sai Medicals'],
    ['A1 Laundry', 'A-1 Laundry'],
    ["Domino's Pizza", 'Dominos'],
    ['Hotel Shivam', 'Shivam Restaurant'],
    ['Sai Medical', 'Sai Krupa Medical'],
    ['Tailor', 'Lakshmi Tailors'],
    ['Café Mocha', 'Cafe Mocha'],
    ['Kumar & Sons', 'Kumar and Sons'],
    ['लक्ष्मी टेलर्स', 'लक्ष्मी  टेलर्स'],
  ])('%j and %j are probably the same place', (a, b) => {
    expect(isSimilarName(a, b)).toBe(true);
    expect(isSimilarName(b, a)).toBe(true);
  });

  it.each([
    ['Lakshmi Tailors', 'Ganesh Tailors'],
    ['Sai Medical', 'Apollo Pharmacy'],
    ['Shree Ganesh Kirana', 'Shree Balaji Kirana'],
    ['Joshi Wadewale', 'Chitale Bandhu'],
    ['Hotel Shivam', 'Hotel Vaishali'],
    ['Mehta Clinic', 'Desai Dental Clinic'],
  ])('%j and %j are different places', (a, b) => {
    expect(isSimilarName(a, b)).toBe(false);
    expect(isSimilarName(b, a)).toBe(false);
  });

  it('ranks a closer spelling higher than one name inside the other', () => {
    expect(nameSimilarity('Lakshmi Tailors', 'Laxmi Tailors')).toBeGreaterThan(
      nameSimilarity('Lakshmi Tailors', 'Tailor'),
    );
    expect(nameSimilarity('Sai Medical', 'Sai Medicals')).toBeGreaterThan(
      nameSimilarity('Sai Medical', 'Sai Krupa Medical'),
    );
  });

  it('finds nothing alike in names made only of joining words or punctuation', () => {
    expect(nameSimilarity('The', 'The')).toBe(0);
    expect(nameSimilarity('---', 'Lakshmi Tailors')).toBe(0);
  });
});

describe('searchScore', () => {
  it.each([
    ['laks', 'Lakshmi Tailors'],
    ['laxmi', 'Lakshmi Tailors'],
    ['Lakshmi tail', 'Lakshmi Tailors'],
    ['tailor', 'Lakshmi Tailors'],
    ['shri', 'Shree Ganesh Kirana'],
    ['ganesh', 'Shree Ganesh Kirana'],
  ])('%j finds %j as you type', (typed, name) => {
    expect(searchScore(typed, name)).toBe(1);
  });

  it('tolerates a typo in a whole word', () => {
    expect(searchScore('Lakshmi Tailers', 'Lakshmi Tailors')).toBeGreaterThanOrEqual(
      SEARCH_MATCH_THRESHOLD,
    );
  });

  it.each([
    ['ganesh', 'Lakshmi Tailors'],
    ['xyz', 'Lakshmi Tailors'],
    ['the', 'Lakshmi Tailors'],
  ])('%j does not find %j', (typed, name) => {
    expect(searchScore(typed, name)).toBeLessThan(SEARCH_MATCH_THRESHOLD);
  });
});
