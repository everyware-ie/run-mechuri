import Foundation
import CoreGraphics
@main struct SegmentedRouteChecks {
  static func main() {
    let points = [RouteVertex(point: CGPoint(x: 0, y: 0), segment: 0), RouteVertex(point: CGPoint(x: 10, y: 0), segment: 0),
      RouteVertex(point: CGPoint(x: 1000, y: 0), segment: 2), RouteVertex(point: CGPoint(x: 1010, y: 0), segment: 2)]
    let distances = SegmentedRoute.cumulative(points)
    precondition(distances == [0, 10, 10, 20], "Missing route must not add distance")
    let mid = SegmentedRoute.prefix(distance: 15, points: points, cumulative: distances)
    precondition(mid.last!.x == 1005 && mid.last!.segment == 2, "Interpolation starts within the next segment")
    let boundary = SegmentedRoute.prefix(distance: 10, points: points, cumulative: distances)
    precondition(boundary.last!.segment == 2 && boundary.last!.x == 1000, "Boundary crosses with a move, never a line")
    precondition(SegmentedRoute.prefix(distance: 0, points: points, cumulative: distances).count == 1)
    precondition(SegmentedRoute.prefix(distance: 20, points: points, cumulative: distances).count == 4)
    precondition(SegmentedRoute.cumulative([]).isEmpty)
    let middle = SegmentedRoute.slice(from: 5, to: 15, points: points, cumulative: distances)
    precondition(middle.first!.x == 5 && middle.last!.x == 1005, "Slice ends are interpolated")
    precondition(middle.contains { $0.segment == 2 }, "Slice keeps the segment change")
    precondition(SegmentedRoute.slice(from: 12, to: 12, points: points, cumulative: distances).isEmpty, "Empty range")
    let clamped = SegmentedRoute.slice(from: -5, to: 50, points: points, cumulative: distances)
    precondition(clamped.first!.x == 0 && clamped.last!.x == 1010, "Slice clamps to the route")
    print("Segmented route: 10 checks passed")
  }
}
