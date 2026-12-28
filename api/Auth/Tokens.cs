using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using RepairBooking.Api.Domain;

namespace RepairBooking.Api.Auth;

public class JwtOptions
{
    public string Key { get; set; } = "";
    public int Hours { get; set; } = 10;
}

/// <summary>Makes the signed token that staff send with every request.</summary>
public class Tokens(IOptions<JwtOptions> options, TimeProvider clock)
{
    public const string Issuer = "repair-booking";

    public (string Token, DateTime Expires) Create(StaffUser user)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var expires = now.AddHours(options.Value.Hours);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = Issuer,
            IssuedAt = now,
            NotBefore = now,
            Expires = expires,
            Subject = new ClaimsIdentity(
            [
                new Claim("sub", user.Id.ToString()),
                new Claim("name", user.Name),
                new Claim("role", user.Role)
            ]),
            SigningCredentials = new SigningCredentials(KeyFrom(options.Value.Key), SecurityAlgorithms.HmacSha256)
        });
        return (token, expires);
    }

    public static SymmetricSecurityKey KeyFrom(string key) => new(System.Text.Encoding.UTF8.GetBytes(key));

    /// <summary>
    /// A real site must set Jwt:Key itself. A demo gets a random one at start,
    /// so no working key is ever stored in the code.
    /// </summary>
    public static string KeyOrDemo(string? configured, bool demo)
    {
        if (!string.IsNullOrWhiteSpace(configured))
            return configured.Length >= 32
                ? configured
                : throw new InvalidOperationException("Jwt:Key must be at least 32 characters long.");
        return demo
            ? Convert.ToHexString(RandomNumberGenerator.GetBytes(32))
            : throw new InvalidOperationException("Set Jwt:Key to a random text of at least 32 characters.");
    }
}
