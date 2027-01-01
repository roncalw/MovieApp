import React from 'react';
import { TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MovieSearchScreen } from '../src/search/advanced/MovieSearchScreen';
import { SearchByMovieTitleScreen } from '../src/search/title/SearchByMovieTitleScreen';
import { HeaderMovieSearch } from '../src/search/advanced/HeaderMovieSearch';
import { MovieResults } from '../src/search/results/MovieResults';
import {
  fetchMovieSearchResults,
  fetchMovieTitleSearchResults,
} from '../src/api/tmdb/services/movieService';

// Keep the screens and TanStack pagination real. Fail only the service calls
// so the tests can verify the exact title, filters and cursor sent on retry.
jest.mock('../src/api/tmdb/services/movieService', () => ({
  fetchMovieSearchResults: jest.fn(),
  fetchMovieTitleSearchResults: jest.fn(),
}));
jest.mock('../src/api/cloudflare/streamingProviderService', () => ({}));
jest.mock('@react-native-vector-icons/ionicons/static', () => () => null);
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({}),
  useRoute: () => ({}),
  useFocusEffect: () => {},
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock('../src/hooks/useDetailNavigation', () => ({
  useDetailNavigation: () => ({}),
}));
jest.mock('../src/shared/refresh/usePageRefresh', () => ({
  usePageRefresh: () => ({}),
}));
jest.mock('../src/search/shared/SearchPageResetCoordinator', () => ({
  useRegisterSearchPageReset: () => {},
}));
jest.mock('../src/search/advanced/useAdvancedSearchGestureRouting', () => ({
  useAdvancedSearchGestureRouting: () => ({}),
}));
jest.mock('../src/utils/storage/movieUserListsStorage', () => ({
  getStoredMovieIds: async () => new Set([1]),
}));
jest.mock('../src/search/title/useTitleSearchCardData', () => ({
  useTitleSearchCardData: (moviesWithCardData: unknown[]) => ({
    moviesWithCardData,
    resetCardDataState: jest.fn(),
  }),
}));
jest.mock('../src/search/advanced/HeaderMovieSearch', () => ({
  HeaderMovieSearch: () => null,
}));
jest.mock('../src/shared/header/HeaderNavButton', () => ({
  HeaderNavButton: () => null,
}));
jest.mock('../src/shared/header/HeaderActionRow', () => ({
  HeaderActionRow: () => null,
}));
jest.mock('../src/search/results/MovieResults', () => ({
  MovieResults: ({
    ListHeaderComponent,
    ListEmptyComponent,
  }: React.ComponentProps<typeof MovieResults>) => (
    <>
      {ListHeaderComponent}
      {ListEmptyComponent}
    </>
  ),
}));
const advanced = fetchMovieSearchResults as jest.Mock;
const title = fetchMovieTitleSearchResults as jest.Mock;
let client: QueryClient;
let tree: TestRenderer.ReactTestRenderer;
const header = () => tree.root.findByType(HeaderMovieSearch).props;
const results = () => tree.root.findByType(MovieResults).props;
const input = () => tree.root.findByType(TextInput).props;
function pressButton(label: string) {
  const button = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
  expect(button).toBeDefined();
  button.props.onPress();
}

function retryTwice() {
  // Two taps before the loading indicator appears should share one request.
  pressButton('Try Again');
  pressButton('Try Again');
}
async function update(action: () => void) {
  await act(async () => {
    action();
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(20);
  });
}
async function mount(screen: React.ReactElement) {
  await update(() => {
    tree = TestRenderer.create(
      <QueryClientProvider client={client}>{screen}</QueryClientProvider>,
    );
  });
}
beforeEach(() => {
  jest.useFakeTimers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  act(() => tree?.unmount());
  client.clear();
  jest.useRealTimers();
  jest.resetAllMocks();
});
test('title retry preserves the title and returns the recovered movie', async () => {
  const movie = { id: 2, title: 'The Matrix' };
  title
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce({ movies: [movie] });
  await mount(<SearchByMovieTitleScreen />);
  await update(() => input().onChangeText!('The Matrix'));
  await update(() => pressButton('Search by movie title'));
  await update(retryTwice);
  expect(title.mock.calls).toEqual([['The Matrix'], ['The Matrix']]);
  expect(input().value).toBe('The Matrix');
  expect(results().movies).toEqual([movie]);
});
test.each([
  { page: 'first', laterPage: false },
  { page: 'second', laterPage: true },
])(
  'advanced retry recovers the $page page without losing filters or repeating successful requests',
  async ({ laterPage }) => {
    const first = { movies: [{ id: 1 }, { id: 2 }], nextCursor: 'second' };
    const last = { movies: [{ id: 3 }], nextCursor: null };
    if (laterPage) advanced.mockResolvedValueOnce(first);
    advanced
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(last);
    await mount(<MovieSearchScreen />);
    await update(() => header().onToggleExcludeSeenMovies());
    const filters = {
      ...header().appliedParams,
      movieGenres: ['28'],
      movieStreamers: ['8'],
      movieRatings: 'PG-13',
      movieOriginalLanguages: ['en', 'es'],
      movieVoteCount: '5000',
      movieSortBy: 'vote_average.desc',
    };
    await update(() => header().onSubmitFilters(filters));
    // Let Exclude Seen finish requesting the second page before checking for a retry loop.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });
    const requests = laterPage
      ? [
          [filters, null],
          [filters, 'second'],
        ]
      : [[filters, null]];
    expect(advanced.mock.calls).toEqual(requests);
    expect(results().hasNextPage).toBe(false);
    await update(retryTwice);
    expect(advanced.mock.calls).toEqual([
      ...requests,
      requests[requests.length - 1],
    ]);
    expect(header().appliedParams).toEqual(filters);
    expect(header().excludeSeenMovies).toBe(true);
    expect(results().movies).toEqual(
      laterPage ? [{ id: 2 }, { id: 3 }] : [{ id: 3 }],
    );
  },
);
