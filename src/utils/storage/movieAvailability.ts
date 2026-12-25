import type { movieType } from '../../types/movie/MovieTypes';

// Unknown streaming availability cannot establish that payment is required.
function hasNoIncludedStream(movie: movieType) {
  return (
    movie.available_with_subscription === false &&
    movie.available_with_ads === false
  );
}

export function requiresRentOrBuy(movie: movieType) {
  return hasNoIncludedStream(movie) && movie.available_to_rent_or_buy === true;
}

export function requiresTheaterTicket(movie: movieType) {
  return hasNoIncludedStream(movie) && movie.available_in_theaters === true;
}
