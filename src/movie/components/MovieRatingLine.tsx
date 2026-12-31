import React from 'react';
import { Text } from 'react-native';
import { useMovieListImdbRatingQuery } from '../../hooks/useMovieSearchQuery';
import { movieDetailStyles as styles } from '../../styles/movie/movieDetailStyles';

export function MovieRatingLine({
  movieId,
  rating,
}: {
  movieId: number;
  rating: string;
}) {
  const { data } = useMovieListImdbRatingQuery(movieId);
  const label = [
    data?.available_in_theaters === true ? 'In Theaters' : null,
    rating ? `Rated: ${rating}` : null,
  ]
    .filter(Boolean)
    .join(' - ');

  return label ? (
    <Text
      allowFontScaling={false}
      style={styles.boldMetaText}
      numberOfLines={1}
    >
      {label}
    </Text>
  ) : null;
}
