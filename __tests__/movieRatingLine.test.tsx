import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { MovieRatingLine } from '../src/movie/components/MovieRatingLine';
import { useMovieListImdbRatingQuery } from '../src/hooks/useMovieSearchQuery';

jest.mock('../src/hooks/useMovieSearchQuery', () => ({
  useMovieListImdbRatingQuery: jest.fn(),
}));

test.each([
  ['PG-13', true, 'In Theaters - Rated: PG-13'],
  ['PG-13', false, 'Rated: PG-13'],
  ['PG-13', undefined, 'Rated: PG-13'],
  ['', true, 'In Theaters'],
  ['', false, null],
] as const)('rating %s and theater status %s', (rating, showing, expected) => {
  (useMovieListImdbRatingQuery as jest.Mock).mockReturnValue({
    data:
      showing === undefined ? undefined : { available_in_theaters: showing },
  });
  let screen!: TestRenderer.ReactTestRenderer;
  act(() => {
    screen = TestRenderer.create(
      <MovieRatingLine movieId={603} rating={rating} />,
    );
  });
  if (expected === null) {
    expect(screen.toJSON()).toBeNull();
  } else {
    const line = screen.root.findByType(Text);
    expect(line.props.children).toBe(expected);
    expect(line.props.numberOfLines).toBe(1);
  }
  act(() => screen.unmount());
});
