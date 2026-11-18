using Microsoft.Extensions.Logging;

namespace Mostrar.Infrastructure.Setup;

public static partial class SetupLog
{
    [LoggerMessage(Level = LogLevel.Warning, Message = "First-time setup is required. Open the app in a browser and enter this setup key: {SetupKey}")]
    public static partial void SetupRequired(ILogger logger, string setupKey);
}
