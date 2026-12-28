using System.Text.Json;
using Microsoft.Extensions.Caching.Distributed;

namespace RepairBooking.Api.Data;

/// <summary>
/// A small cache on top of Redis (or memory, when no Redis is set).
///
/// Every topic has a version, and the version is part of the key. A change
/// writes a new version, so everything cached before it is never read again.
/// That also covers a slow reader: if it loaded old rows just before a change,
/// it stores them under the old version, where nobody looks.
///
/// If Redis is down the app keeps working and reads from the database.
/// </summary>
public class VersionedCache(IDistributedCache cache, ILogger<VersionedCache> log)
{
    private static readonly DistributedCacheEntryOptions DataLife =
        new() { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(1) };

    // Must outlive the data, or an old version could come back into use.
    private static readonly DistributedCacheEntryOptions VersionLife =
        new() { AbsoluteExpirationRelativeToNow = TimeSpan.FromDays(1) };

    public async Task<T> GetOrLoad<T>(string topic, Func<Task<T>> load)
    {
        string key;
        try
        {
            var version = await cache.GetStringAsync(VersionKey(topic)) ?? "0";
            key = $"data:{topic}:{version}";
            var hit = await cache.GetStringAsync(key);
            if (hit is not null) return JsonSerializer.Deserialize<T>(hit)!;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.LogWarning("Cache not reachable, reading {Topic} from the database: {Reason}", topic, e.Message);
            return await load();
        }

        var fresh = await load();
        try
        {
            await cache.SetStringAsync(key, JsonSerializer.Serialize(fresh), DataLife);
        }
        catch (Exception e)
        {
            log.LogWarning("Could not cache {Topic}: {Reason}", topic, e.Message);
        }
        return fresh;
    }

    public async Task Changed(string topic)
    {
        try
        {
            await cache.SetStringAsync(VersionKey(topic), Guid.NewGuid().ToString("N"), VersionLife);
        }
        catch (Exception e)
        {
            log.LogWarning("Could not refresh {Topic} in the cache: {Reason}", topic, e.Message);
        }
    }

    private static string VersionKey(string topic) => $"version:{topic}";
}
