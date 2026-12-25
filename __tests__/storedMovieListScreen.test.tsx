import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { FavoritesWatchOptions } from '../src/drawer/FavoritesWatchOptions';
import { StoredMovieListScreen } from '../src/drawer/StoredMovieListScreen';
import { loadMovieCardDataForMovies } from '../src/utils/storage/movieCardData';
import {
  getStoredMovieListData,
  saveRefreshedStoredMovieList,
} from '../src/utils/storage/movieUserListsStorage';
import { getLocalCalendarDate } from '../src/utils/storage/localCalendarDate';
import type { movieType } from '../src/types/movie/MovieTypes';

let mockFocusEffectCallback: (() => void | (() => void)) | undefined;

jest.mock('@react-navigation/native', () => ({
  DrawerActions: { openDrawer: jest.fn() },
  useFocusEffect: (callback: () => void | (() => void)) => {
    mockFocusEffectCallback = callback;
  },
  useNavigation: () => ({ dispatch: jest.fn(), navigate: jest.fn() }),
}));

jest.mock('../src/hooks/useDetailNavigation', () => ({
  useDetailNavigation: () => ({ openMovieDetail: jest.fn() }),
}));

jest.mock('../src/utils/storage/movieCardData', () => ({
  loadMovieCardDataForMovies: jest.fn(),
  sortMoviesByImdbRating: (movies: movieType[]) =>
    [...movies].sort(
      (left, right) => (right.imdb_rating ?? -1) - (left.imdb_rating ?? -1),
    ),
}));

jest.mock('../src/utils/storage/movieUserListsStorage', () => ({
  MOVIE_FAVORITES_STORAGE_KEY: 'movieFavoritesData',
  getStoredMovieListData: jest.fn(),
  saveRefreshedStoredMovieList: jest.fn(),
  storedMovieHasCompleteCardData: (storedMovie: movieType) =>
    (typeof storedMovie.imdb_rating === 'number' ||
      storedMovie.imdb_rating === null) &&
    typeof storedMovie.available_with_subscription === 'boolean' &&
    typeof storedMovie.available_with_ads === 'boolean' &&
    typeof storedMovie.available_to_rent_or_buy === 'boolean',
  storedMovieToMovieType: (storedMovie: movieType) => storedMovie,
}));

jest.mock('../src/shared/refresh/usePageRefresh', () => ({
  usePageRefresh: (onRefresh: () => Promise<void>) => ({
    onRefresh,
    refreshing: false,
  }),
}));

jest.mock('../src/search/results/MovieResults', () => {
  const MockReact = require('react');
  const { View: MockView } = require('react-native');

  return {
    MovieResults: ({
      movies,
      ListHeaderComponent,
      onRefresh,
      onMoviePress,
    }: any) =>
      MockReact.createElement(
        MockView,
        { testID: 'stored-movie-results', movies, onRefresh, onMoviePress },
        ListHeaderComponent,
      ),
  };
});

jest.mock('../src/shared/refresh/RefreshableScrollView', () => {
  const MockReact = require('react');
  const { View: MockView } = require('react-native');

  return {
    RefreshableScrollView: ({ children, onRefresh }: any) =>
      MockReact.createElement(
        MockView,
        { testID: 'stored-movie-empty-list', onRefresh },
        children,
      ),
  };
});

jest.mock('../src/shared/header/DrawerScreenHeader', () => {
  const MockReact = require('react');
  const { View: MockView } = require('react-native');

  return {
    DrawerScreenHeader: () =>
      MockReact.createElement(MockView, { testID: 'stored-movie-header' }),
  };
});

jest.mock('../src/shared/header/HeaderNavButton', () => ({
  HeaderNavButton: () => null,
}));

function movie(id: number, imdbRating = 7) {
  return {
    id,
    title: `Movie ${id}`,
    vote_average: imdbRating,
    imdb_rating: imdbRating,
    available_with_subscription: true,
    available_with_ads: false,
    available_to_rent_or_buy: false,
  } as movieType;
}

const today = getLocalCalendarDate();

function storedData(movies: movieType[], date: string | null = today) {
  return {
    movies: movies as any[],
    cardDataRefreshedLocalDate: date,
  };
}

async function runCurrentFocusEffect(): Promise<(() => void) | undefined> {
  const cleanupHolder: { current?: () => void } = {};

  await act(async () => {
    const cleanup = mockFocusEffectCallback?.();

    if (typeof cleanup === 'function') {
      cleanupHolder.current = cleanup;
    }

    await Promise.resolve();
    await Promise.resolve();
  });

  return cleanupHolder.current;
}

function hasLoadingMessage(component: TestRenderer.ReactTestRenderer) {
  return component.root
    .findAllByType(Text)
    .some(node => node.props.children === 'Loading movies...');
}

describe('StoredMovieListScreen focus synchronization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusEffectCallback = undefined;
    jest
      .mocked(loadMovieCardDataForMovies)
      .mockImplementation(async movies => movies);
    jest.mocked(saveRefreshedStoredMovieList).mockResolvedValue(true);
  });

  test.each([
    ['Favorites', 'movieFavoritesData' as const],
    ['Seen', 'movieSeenData' as const],
  ])(
    'keeps the populated %s grid unchanged when its saved IDs did not change',
    async (_label, storageKey) => {
      const savedMovie = movie(1);
      jest
        .mocked(getStoredMovieListData)
        .mockResolvedValue(storedData([savedMovie]));

      let component!: TestRenderer.ReactTestRenderer;
      act(() => {
        component = TestRenderer.create(
          <StoredMovieListScreen
            title="Stored Movies"
            emptyMessage="No stored movies."
            storageKey={storageKey}
          />,
        );
      });

      const firstCleanup = await runCurrentFocusEffect();
      const firstMovies = component.root.findByProps({
        testID: 'stored-movie-results',
      }).props.movies;

      expect(hasLoadingMessage(component)).toBe(false);
      expect(loadMovieCardDataForMovies).not.toHaveBeenCalled();

      act(() => firstCleanup?.());
      const secondCleanup = await runCurrentFocusEffect();
      const secondMovies = component.root.findByProps({
        testID: 'stored-movie-results',
      }).props.movies;

      expect(secondMovies).toBe(firstMovies);
      expect(hasLoadingMessage(component)).toBe(false);
      expect(loadMovieCardDataForMovies).not.toHaveBeenCalled();

      act(() => secondCleanup?.());
      act(() => component.unmount());
    },
  );

  test('removes an unfavorited movie without performing another card-data load', async () => {
    const firstMovie = movie(1);
    const removedMovie = movie(2);
    jest
      .mocked(getStoredMovieListData)
      .mockResolvedValueOnce(storedData([firstMovie, removedMovie]))
      .mockResolvedValueOnce(storedData([firstMovie]));

    let component!: TestRenderer.ReactTestRenderer;
    act(() => {
      component = TestRenderer.create(
        <StoredMovieListScreen
          title="My Movie Favorites"
          emptyMessage="No favorite movies yet."
          storageKey="movieFavoritesData"
        />,
      );
    });

    const firstCleanup = await runCurrentFocusEffect();
    act(() => firstCleanup?.());
    const secondCleanup = await runCurrentFocusEffect();
    const renderedMovies = component.root.findByProps({
      testID: 'stored-movie-results',
    }).props.movies as movieType[];

    expect(renderedMovies.map(renderedMovie => renderedMovie.id)).toEqual([1]);
    expect(loadMovieCardDataForMovies).not.toHaveBeenCalled();
    expect(hasLoadingMessage(component)).toBe(false);

    act(() => secondCleanup?.());
    act(() => component.unmount());
  });

  test('loads card data only for a newly added saved movie', async () => {
    const firstMovie = movie(1);
    const addedMovie = {
      ...movie(2, 8),
      imdb_rating: undefined,
      available_with_subscription: undefined,
      available_with_ads: undefined,
      available_to_rent_or_buy: undefined,
    };
    jest
      .mocked(getStoredMovieListData)
      .mockResolvedValueOnce(storedData([firstMovie]))
      .mockResolvedValue(storedData([firstMovie, addedMovie as movieType]));
    jest
      .mocked(loadMovieCardDataForMovies)
      .mockImplementation(async movies =>
        movies.map(loadedMovie => movie(loadedMovie.id, 8)),
      );

    let component!: TestRenderer.ReactTestRenderer;
    act(() => {
      component = TestRenderer.create(
        <StoredMovieListScreen
          title="Movies I Have Seen"
          emptyMessage="No seen movies yet."
          storageKey="movieSeenData"
        />,
      );
    });

    const firstCleanup = await runCurrentFocusEffect();
    act(() => firstCleanup?.());
    const secondCleanup = await runCurrentFocusEffect();
    const renderedMovies = component.root.findByProps({
      testID: 'stored-movie-results',
    }).props.movies as movieType[];

    expect(loadMovieCardDataForMovies).toHaveBeenCalledTimes(1);
    expect(
      jest
        .mocked(loadMovieCardDataForMovies)
        .mock.calls[0][0].map(loadedMovie => loadedMovie.id),
    ).toEqual([2]);
    expect(renderedMovies.map(renderedMovie => renderedMovie.id)).toEqual([
      2, 1,
    ]);
    expect(hasLoadingMessage(component)).toBe(false);

    act(() => secondCleanup?.());
    act(() => component.unmount());
  });

  test('shows saved movies before an older daily card-data refresh finishes', async () => {
    const savedMovies = [movie(1, 7), movie(2, 8)];
    let finishCardDataRefresh!: (movies: movieType[]) => void;
    const pendingCardDataRefresh = new Promise<movieType[]>(resolve => {
      finishCardDataRefresh = resolve;
    });
    jest
      .mocked(getStoredMovieListData)
      .mockResolvedValue(storedData(savedMovies, '2026-08-24'));
    jest
      .mocked(loadMovieCardDataForMovies)
      .mockReturnValue(pendingCardDataRefresh);

    let component!: TestRenderer.ReactTestRenderer;
    act(() => {
      component = TestRenderer.create(
        <StoredMovieListScreen
          title="My Movie Favorites"
          emptyMessage="No favorite movies yet."
          storageKey="movieFavoritesData"
        />,
      );
    });

    const cleanup = await runCurrentFocusEffect();
    const immediatelyRenderedMovies = component.root.findByProps({
      testID: 'stored-movie-results',
    }).props.movies as movieType[];

    expect(
      immediatelyRenderedMovies.map(renderedMovie => renderedMovie.id),
    ).toEqual([2, 1]);
    expect(hasLoadingMessage(component)).toBe(false);
    expect(loadMovieCardDataForMovies).toHaveBeenCalledTimes(1);
    expect(
      jest
        .mocked(loadMovieCardDataForMovies)
        .mock.calls[0][0].map(loadedMovie => loadedMovie.id),
    ).toEqual([1, 2]);

    await act(async () => {
      finishCardDataRefresh([movie(1, 9), movie(2, 8)]);
      await pendingCardDataRefresh;
      await Promise.resolve();
    });

    const refreshedMovies = component.root.findByProps({
      testID: 'stored-movie-results',
    }).props.movies as movieType[];

    expect(refreshedMovies.map(renderedMovie => renderedMovie.id)).toEqual([
      2, 1,
    ]);
    expect(
      refreshedMovies.map(renderedMovie => renderedMovie.imdb_rating),
    ).toEqual([8, 9]);
    expect(saveRefreshedStoredMovieList).toHaveBeenCalledWith(
      'movieFavoritesData',
      [expect.objectContaining({ id: 1 }), expect.objectContaining({ id: 2 })],
      today,
    );

    act(() => cleanup?.());
    act(() => component.unmount());
  });

  test('pull-to-refresh reloads the complete list even on the same day', async () => {
    const savedMovies = [movie(1, 7), movie(2, 8)];
    jest
      .mocked(getStoredMovieListData)
      .mockResolvedValue(storedData(savedMovies));
    jest
      .mocked(loadMovieCardDataForMovies)
      .mockResolvedValue([movie(2, 8), movie(1, 7)]);

    let component!: TestRenderer.ReactTestRenderer;
    act(() => {
      component = TestRenderer.create(
        <StoredMovieListScreen
          title="Movies I Have Seen"
          emptyMessage="No seen movies yet."
          storageKey="movieSeenData"
        />,
      );
    });

    const cleanup = await runCurrentFocusEffect();
    const results = component.root.findByProps({
      testID: 'stored-movie-results',
    });

    expect(loadMovieCardDataForMovies).not.toHaveBeenCalled();

    await act(async () => {
      await results.props.onRefresh();
    });

    expect(loadMovieCardDataForMovies).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(loadMovieCardDataForMovies).mock.calls[0][0],
    ).toHaveLength(2);

    act(() => cleanup?.());
    act(() => component.unmount());
  });
});

test('Favorites filters availability without changing storage and resets on return', async () => {
  const streaming = { ...movie(1), available_in_theaters: true };
  const purchase = {
    ...movie(2),
    available_with_subscription: false,
    available_with_ads: false,
    available_to_rent_or_buy: true,
  };
  const unknown = {
    ...movie(3),
    available_with_subscription: null,
    available_with_ads: null,
    available_to_rent_or_buy: null,
  };
  jest.mocked(getStoredMovieListData).mockResolvedValue(
    storedData([
      streaming,
      purchase,
      unknown,
      {
        ...purchase,
        id: 4,
        available_to_rent_or_buy: false,
        available_in_theaters: true,
      },
      {
        ...purchase,
        id: 5,
        available_with_ads: true,
        available_in_theaters: true,
      },
    ]),
  );
  jest
    .mocked(loadMovieCardDataForMovies)
    .mockImplementation(async movies => movies);
  jest.mocked(saveRefreshedStoredMovieList).mockResolvedValue(true);
  let component!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    component = TestRenderer.create(
      <StoredMovieListScreen
        title="Favorites"
        emptyMessage="No favorites."
        storageKey="movieFavoritesData"
      />,
    );
  });
  const cleanup = await runCurrentFocusEffect();
  jest.mocked(saveRefreshedStoredMovieList).mockClear();
  const visibleIds = () =>
    component.root
      .findByProps({ testID: 'stored-movie-results' })
      .props.movies.map((item: movieType) => item.id);
  expect(visibleIds()).toEqual([1, 2, 3, 4, 5]);
  act(() =>
    component.root
      .findByType(FavoritesWatchOptions)
      .props.onChange('Rent or Buy'),
  );
  expect(visibleIds()).toEqual([2]);
  act(() =>
    component.root
      .findByType(FavoritesWatchOptions)
      .props.onChange('In Theaters'),
  );
  expect(visibleIds()).toEqual([4]);
  act(() =>
    component.root
      .findByType(FavoritesWatchOptions)
      .props.onChange('Direct Subscriptions'),
  );
  expect(visibleIds()).toEqual([1, 5]);
  expect(saveRefreshedStoredMovieList).not.toHaveBeenCalled();
  act(() => cleanup?.());
  await runCurrentFocusEffect();
  expect(component.root.findByType(FavoritesWatchOptions).props.value).toBe(
    'Show All',
  );
  expect(visibleIds()).toEqual([1, 2, 3, 4, 5]);
  act(() => component.unmount());
});

test.each(['Rent or Buy', 'Direct Subscriptions'] as const)(
  'pull-to-refresh resets %s before the refresh finishes',
  async option => {
    const savedMovies = [
      movie(1),
      {
        ...movie(2),
        available_with_subscription: false,
        available_with_ads: false,
        available_to_rent_or_buy: true,
      },
    ];
    jest
      .mocked(getStoredMovieListData)
      .mockResolvedValue(storedData(savedMovies));
    jest.mocked(saveRefreshedStoredMovieList).mockResolvedValue(true);
    let component!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      component = TestRenderer.create(
        <StoredMovieListScreen
          title="Favorites"
          emptyMessage="No favorites."
          storageKey="movieFavoritesData"
        />,
      );
    });
    const cleanup = await runCurrentFocusEffect();
    act(() =>
      component.root.findByType(FavoritesWatchOptions).props.onChange(option),
    );
    let finishRefresh!: (movies: movieType[]) => void;
    jest.mocked(loadMovieCardDataForMovies).mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishRefresh = resolve;
        }),
    );
    let refresh!: Promise<void>;
    await act(async () => {
      refresh = component.root
        .findByProps({ testID: 'stored-movie-results' })
        .props.onRefresh();
      await Promise.resolve();
    });
    expect(component.root.findByType(FavoritesWatchOptions).props.value).toBe(
      'Show All',
    );
    expect(
      component.root.findByProps({ testID: 'stored-movie-results' }).props
        .movies,
    ).toHaveLength(2);
    await act(async () => {
      finishRefresh(savedMovies);
      await refresh;
    });
    expect(component.root.findByType(FavoritesWatchOptions).props.value).toBe(
      'Show All',
    );
    act(() => {
      cleanup?.();
      component.unmount();
    });
  },
);

test('returning from Movie Detail preserves the Favorites filter and visible list', async () => {
  const savedMovies = [
    movie(1),
    {
      ...movie(2),
      available_with_subscription: false,
      available_with_ads: false,
      available_to_rent_or_buy: true,
    },
  ];
  jest
    .mocked(getStoredMovieListData)
    .mockResolvedValue(storedData(savedMovies));
  let component!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    component = TestRenderer.create(
      <StoredMovieListScreen
        title="Favorites"
        emptyMessage="No favorites."
        storageKey="movieFavoritesData"
      />,
    );
  });
  const cleanup = await runCurrentFocusEffect();
  act(() =>
    component.root
      .findByType(FavoritesWatchOptions)
      .props.onChange('Direct Subscriptions'),
  );
  const results = () =>
    component.root.findByProps({ testID: 'stored-movie-results' });
  const filteredMovies = results().props.movies;
  act(() => results().props.onMoviePress(savedMovies[0]));
  act(() => cleanup?.());
  const detailReturnCleanup = await runCurrentFocusEffect();
  expect(component.root.findByType(FavoritesWatchOptions).props.value).toBe(
    'Direct Subscriptions',
  );
  expect(results().props.movies).toBe(filteredMovies);
  act(() => detailReturnCleanup?.());
  await runCurrentFocusEffect();
  expect(component.root.findByType(FavoritesWatchOptions).props.value).toBe(
    'Show All',
  );
  act(() => component.unmount());
});
