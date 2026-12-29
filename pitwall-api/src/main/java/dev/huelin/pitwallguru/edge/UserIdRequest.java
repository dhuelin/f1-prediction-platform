package dev.huelin.pitwallguru.edge;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;

import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.stream.Stream;

/**
 * The request as the controllers see it: any X-User-Id the client sent is gone,
 * and the one from a verified JWT (or none) is in its place.
 */
final class UserIdRequest extends HttpServletRequestWrapper {

    static final String USER_ID_HEADER = "X-User-Id";

    private final String userId; // null: no authenticated user

    UserIdRequest(HttpServletRequest request, String userId) {
        super(request);
        this.userId = userId;
    }

    private static boolean isUserIdHeader(String name) {
        return USER_ID_HEADER.equalsIgnoreCase(name);
    }

    @Override
    public String getHeader(String name) {
        return isUserIdHeader(name) ? userId : super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
        if (isUserIdHeader(name)) {
            return userId == null ? Collections.emptyEnumeration() : Collections.enumeration(List.of(userId));
        }
        return super.getHeaders(name);
    }

    @Override
    public Enumeration<String> getHeaderNames() {
        Stream<String> others = Collections.list(super.getHeaderNames()).stream()
            .filter(n -> !isUserIdHeader(n));
        List<String> names = (userId == null ? others : Stream.concat(others, Stream.of(USER_ID_HEADER))).toList();
        return Collections.enumeration(names);
    }
}
