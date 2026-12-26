package com.mechuri.runary.drawing;

import java.util.List;

import com.mechuri.runary.drawing.DrawingService.Point;

/**
 * 경로에서 위치를 빼고 모양만 남긴다(FRD §5 올리는 경로).
 *
 * <p>가운데를 0으로 옮기고 경도에 위도의 cos을 곱한다. 앱은 위도의 cos으로 가로를 줄여 그리는데, 위도 0 근처에서는
 * 그 값이 1이라 이미 나간 앱에서도 같은 그림이 된다. 이미 모양인 값에 다시 써도 달라지지 않는다.
 */
final class RouteShape {

    // 소수 6자리는 약 0.1m다. 칸에 그리기에 충분하다
    private static final double PRECISION = 1e6;

    private RouteShape() {
    }

    static List<Point> of(List<Point> points) {
        if (points.isEmpty()) {
            return points;
        }
        double minLat = Double.MAX_VALUE, maxLat = -Double.MAX_VALUE, minLon = Double.MAX_VALUE, maxLon = -Double.MAX_VALUE;
        for (Point p : points) {
            minLat = Math.min(minLat, p.latitude());
            maxLat = Math.max(maxLat, p.latitude());
            minLon = Math.min(minLon, p.longitude());
            maxLon = Math.max(maxLon, p.longitude());
        }
        double midLat = (minLat + maxLat) / 2;
        double midLon = (minLon + maxLon) / 2;
        double kx = Math.cos(Math.toRadians(midLat));
        return points.stream()
                .map(p -> new Point(round(p.latitude() - midLat), round((p.longitude() - midLon) * kx)))
                .toList();
    }

    /** 목록의 작은 그림에 쓸 만큼만 고르게 남긴다. 처음과 끝은 남는다. */
    static List<Point> thin(List<Point> points, int max) {
        if (points.size() <= max) {
            return points;
        }
        double step = (points.size() - 1) / (double) (max - 1);
        return java.util.stream.IntStream.range(0, max).mapToObj(i -> points.get((int) Math.round(i * step))).toList();
    }

    private static double round(double v) {
        double r = Math.round(v * PRECISION) / PRECISION;
        return r == 0 ? 0 : r; // -0.0을 없앤다
    }
}
