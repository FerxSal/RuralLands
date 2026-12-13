package org.example.rurallands.common;

import org.example.rurallands.decision.InvalidDecisionException;
import org.example.rurallands.property.PropertyAlreadyDecidedException;
import org.example.rurallands.property.PropertyNotEditableException;
import org.example.rurallands.property.PropertyNotFoundException;
import org.example.rurallands.review.ReviewNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/** Extends Spring's handler so validation/binding errors are also returned as ProblemDetail. */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler({PropertyNotFoundException.class, ReviewNotFoundException.class})
    ProblemDetail notFound(RuntimeException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
    }

    @ExceptionHandler(PropertyAlreadyDecidedException.class)
    ProblemDetail alreadyDecided(PropertyAlreadyDecidedException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
    }

    @ExceptionHandler(PropertyNotEditableException.class)
    ProblemDetail notEditable(PropertyNotEditableException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
    }

    @ExceptionHandler(InvalidDecisionException.class)
    ProblemDetail invalidDecision(InvalidDecisionException ex) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
    }
}
