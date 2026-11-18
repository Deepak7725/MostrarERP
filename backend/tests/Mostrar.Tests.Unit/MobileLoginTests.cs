using Mostrar.Domain.Identity;

namespace Mostrar.Tests.Unit;

/// <summary>Task 0.5: a mobile number is a login, so every common way of typing it must give the same 10 digits.</summary>
public class MobileLoginTests
{
    [Theory]
    [InlineData("9847012345")]
    [InlineData("98470 12345")]
    [InlineData("98470-12345")]
    [InlineData("+91 98470 12345")]
    [InlineData("+919847012345")]
    [InlineData("919847012345")]
    [InlineData("09847012345")]
    [InlineData("  98470 12345  ")]
    public void Common_forms_are_the_same_number(string typed) =>
        Assert.Equal("9847012345", User.TryNormalizeMobile(typed));

    [Theory]
    [InlineData("")]
    [InlineData("12345")]
    [InlineData("5847012345")]       // Indian mobiles start 6–9
    [InlineData("98470123456")]      // 11 digits not starting with 0
    [InlineData("owner@mostrar.com")]
    [InlineData("98470.12345")]
    public void Anything_else_is_not_a_mobile(string typed) =>
        Assert.Null(User.TryNormalizeMobile(typed));
}
