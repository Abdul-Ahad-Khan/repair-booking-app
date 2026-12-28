using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RepairBooking.Api.Bookings;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Controllers;

[ApiController, Route("api/staff"), Authorize]
public class StaffController(BookingDesk desk) : ControllerBase
{
    private string Me => User.FindFirst("name")?.Value ?? "Staff";

    [HttpGet("board")]
    public Task<BoardView> Board(DateOnly date) => desk.Board(date);

    [HttpPost("bookings")]
    public async Task<ActionResult<TicketView>> Book(NewStaffBooking request)
    {
        var booking = await desk.Book(request, request.BenchId, Me);
        return Created($"/api/bookings/{booking.Code}", await desk.Ticket(booking.Code));
    }

    [HttpPut("bookings/{id:int}/status")]
    public Task<BookingView> Status(int id, StatusChange change) => desk.SetStatus(id, change, Me);

    [HttpPut("bookings/{id:int}/time")]
    public Task<BookingView> Move(int id, Move move) => desk.Move(id, move, Me);

    [HttpPut("bookings/{id:int}/notes")]
    public Task<BookingView> Notes(int id, NotesChange change) => desk.SetNotes(id, change);

    [HttpGet("services"), Authorize(Roles = Roles.Owner)]
    public Task<List<RepairService>> Services() => desk.AllServices();

    [HttpPut("services/{id:int}"), Authorize(Roles = Roles.Owner)]
    public Task<RepairService> ChangeService(int id, ServiceChange change) => desk.ChangeService(id, change);
}
