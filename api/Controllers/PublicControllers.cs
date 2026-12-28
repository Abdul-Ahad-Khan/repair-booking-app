using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using RepairBooking.Api.Auth;
using RepairBooking.Api.Bookings;
using RepairBooking.Api.Data;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Controllers;

public static class Limits
{
    public const string SignIn = "sign-in";
    public const string Book = "book";
    public const string LookUp = "look-up";
}

[ApiController, Route("api")]
public class ShopController(BookingDesk desk, Shop shop) : ControllerBase
{
    [HttpGet("shop")]
    public object About() => new
    {
        shop.Options.Name,
        shop.Options.TimeZone,
        shop.Today,
        LastDay = shop.Today.AddDays(shop.Options.BookAheadDays),
        ClosedOn = shop.Options.ClosedOn.Select(d => (int)d)
    };

    [HttpGet("services")]
    public Task<List<ServiceView>> Services() => desk.Services();

    [HttpGet("availability")]
    public Task<DayView> Availability(DateOnly date, int serviceId) => desk.Day(date, serviceId);
}

[ApiController, Route("api/bookings")]
public class BookingsController(BookingDesk desk) : ControllerBase
{
    [HttpPost, EnableRateLimiting(Limits.Book)]
    public async Task<ActionResult<TicketView>> Book(NewBooking request)
    {
        var booking = await desk.Book(request, benchId: null, by: "Customer");
        return CreatedAtAction(nameof(Ticket), new { code = booking.Code }, await desk.Ticket(booking.Code));
    }

    [HttpGet("{code}"), EnableRateLimiting(Limits.LookUp)]
    public Task<TicketView> Ticket(string code) => desk.Ticket(code);

    [HttpPost("{code}/cancel"), EnableRateLimiting(Limits.LookUp)]
    public Task<TicketView> Cancel(string code) => desk.CancelByCustomer(code);
}

[ApiController, Route("api/auth")]
public class AuthController(ShopDb db, IPasswordHasher<StaffUser> hasher, Tokens tokens) : ControllerBase
{
    public record SignInRequest([Required, StringLength(120)] string Email, [Required, StringLength(200)] string Password);
    public record SignedIn(string Token, DateTime Expires, string Name, string Role);

    // Checked when the email is unknown, so both answers take about the same time.
    private static readonly StaffUser Nobody = new() { Email = "", Name = "", Role = "" };
    private static string? _nobodyHash;

    [HttpPost("sign-in"), EnableRateLimiting(Limits.SignIn)]
    public async Task<ActionResult<SignedIn>> Post(SignInRequest request)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await db.Staff.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email);
        _nobodyHash ??= hasher.HashPassword(Nobody, Guid.NewGuid().ToString());

        var result = hasher.VerifyHashedPassword(user ?? Nobody, user?.PasswordHash ?? _nobodyHash, request.Password);
        if (user is null || result == PasswordVerificationResult.Failed)
            return Problem(statusCode: 401, title: "That email and password don't match.");

        var (token, expires) = tokens.Create(user);
        return new SignedIn(token, expires, user.Name, user.Role);
    }
}
