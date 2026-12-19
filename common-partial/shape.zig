const std = @import("std");
const Constant = @import("../interface/constant.zig");
const wire = @import("../interface/wire.zig");

const format = Constant.constant.format;
const unit = format.direction;
const extra = 8;
pub const range: i64 = Constant.geometry(Constant.constant.weapon.range) << extra;

pub fn round(distance: i64) u32 {
    return @truncate(@as(u64, @bitCast((distance +% (1 << (extra - 1))) >> extra)));
}

pub fn box(ray: wire.Ray, least: [3]i32, most: [3]i32) ?i64 {
    var near: i64 = 0;
    var far: i64 = std.math.maxInt(i64);
    for (least, most, ray.origin, ray.direction) |min, max, origin, part| {
        const low = @as(i64, min) - origin;
        const high = @as(i64, max) - origin;
        if (part == 0) {
            if (low > 0 or high < 0) {
                return null;
            }
            continue;
        }
        const enter, const leave = if (part < 0) .{ -high, -low } else .{ low, high };
        const pace: i64 = @abs(part);
        near = @max(near, @divTrunc(enter << (unit + extra), pace));
        far = @min(far, @divTrunc(leave << (unit + extra), pace));
    }
    return if (near <= far) near else null;
}
