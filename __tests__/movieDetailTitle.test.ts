import { getMovieDetailTitles } from '../src/movie/movieDetailTitle';
import type { movieType } from '../src/types/movie/MovieTypes';

function createMovie(
  title: string,
  alternativeTitles: movieType['alternative_titles'],
) {
  return {
    title,
    alternative_titles: alternativeTitles,
  } as movieType;
}

describe('Movie Detail title', () => {
  test.each([
    [
      'The Good, the Bad and the Ugly',
      'The Good, the Ugly, the Bad',
      'alternative title',
    ],
    ['Focker In-Law', 'Meet the Parents 4', ''],
  ])(
    'keeps %s as the heading and shows %s as the AKA',
    (title, alias, type) => {
      const movie = createMovie(title, {
        titles: [{ iso_3166_1: 'US', title: alias, type }],
      });

      expect(getMovieDetailTitles(movie)).toEqual({
        primaryTitle: title,
        alternateTitles: [alias],
      });
    },
  );

  test('does not duplicate the title when the US and current titles match', () => {
    const movie = createMovie('Good Boy', {
      titles: [{ iso_3166_1: 'US', title: '  good   boy  ', type: '' }],
    });

    expect(getMovieDetailTitles(movie)).toEqual({
      primaryTitle: 'Good Boy',
      alternateTitles: [],
    });
  });

  test('leaves the current title unchanged when no US title exists', () => {
    const movie = createMovie('Good Boy', {
      titles: [{ iso_3166_1: 'GB', title: 'The Good Boy', type: '' }],
    });

    expect(getMovieDetailTitles(movie)).toEqual({
      primaryTitle: 'Good Boy',
      alternateTitles: [],
    });
  });

  test('prefers an unlabelled US alias over a working title on the AKA line', () => {
    const movie = createMovie('Current Title', {
      titles: [
        { iso_3166_1: 'US', title: 'Old Working Name', type: 'working title' },
        { iso_3166_1: 'US', title: 'US Release Name', type: '' },
      ],
    });

    expect(getMovieDetailTitles(movie)).toEqual({
      primaryTitle: 'Current Title',
      alternateTitles: ['US Release Name'],
    });
  });
});
