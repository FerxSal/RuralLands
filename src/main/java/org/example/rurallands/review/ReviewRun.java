package org.example.rurallands.review;

/** Outcome of a review request; {@code created} is false when a recent review was reused. */
public record ReviewRun(ReviewResponse review, boolean created) {
}
