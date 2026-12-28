using Microsoft.EntityFrameworkCore;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Data;

public class ShopDb(DbContextOptions<ShopDb> options) : DbContext(options)
{
    public DbSet<RepairService> Services => Set<RepairService>();
    public DbSet<Bench> Benches => Set<Bench>();
    public DbSet<Booking> Bookings => Set<Booking>();
    public DbSet<BookedSlot> BookedSlots => Set<BookedSlot>();
    public DbSet<StaffUser> Staff => Set<StaffUser>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<RepairService>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(80);
            e.Property(x => x.Description).HasMaxLength(300);
            e.Property(x => x.Price).HasPrecision(10, 2);
        });

        model.Entity<Bench>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(40);
            e.Property(x => x.Mechanic).HasMaxLength(60);
        });

        model.Entity<Booking>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.HasIndex(x => x.Date);
            e.Property(x => x.Code).HasMaxLength(12);
            e.Property(x => x.Price).HasPrecision(10, 2);
            e.Property(x => x.CustomerName).HasMaxLength(80);
            e.Property(x => x.Phone).HasMaxLength(30);
            e.Property(x => x.Bike).HasMaxLength(80);
            e.Property(x => x.Problem).HasMaxLength(500);
            e.Property(x => x.StaffNotes).HasMaxLength(1000);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.HasOne(x => x.Service).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Bench).WithMany().OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Slots).WithOne().HasForeignKey(x => x.BookingId);
            e.HasMany(x => x.Events).WithOne().HasForeignKey(x => x.BookingId);
        });

        // This key is what stops two people getting the same bench at the same time.
        model.Entity<BookedSlot>(e =>
        {
            e.HasKey(x => new { x.BenchId, x.Date, x.Start });
            e.HasOne<Bench>().WithMany().HasForeignKey(x => x.BenchId).OnDelete(DeleteBehavior.Restrict);
        });

        model.Entity<BookingEvent>(e =>
        {
            e.ToTable("BookingEvents");
            e.Property(x => x.What).HasMaxLength(200);
            e.Property(x => x.By).HasMaxLength(80);
        });

        model.Entity<StaffUser>(e =>
        {
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.Email).HasMaxLength(120);
            e.Property(x => x.Name).HasMaxLength(80);
            e.Property(x => x.Role).HasMaxLength(20);
        });
    }
}
