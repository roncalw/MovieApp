import type { movieType } from '../types/movie/MovieTypes';

function normalizeTitleForComparison(title: string) {
  return title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

export type MovieDetailTitles = {
  primaryTitle: string;
  alternateTitles: string[];
};

export function getMovieDetailTitles(movie: movieType): MovieDetailTitles {
  // TMDB's localized title is the heading. A US alternate can be a
  // working title or series name even when its type is blank.
  const primaryTitle = movie.title;
  const usTitles = (movie.alternative_titles?.titles ?? []).filter(
    entry => entry.iso_3166_1.toUpperCase() === 'US' && entry.title.trim(),
  );
  const alternate = (
    usTitles.find(entry => entry.type.trim() === '') ?? usTitles[0]
  )?.title.trim();

  return {
    primaryTitle,
    alternateTitles:
      alternate &&
      normalizeTitleForComparison(alternate) !==
        normalizeTitleForComparison(primaryTitle)
        ? [alternate]
        : [],
  };
}
