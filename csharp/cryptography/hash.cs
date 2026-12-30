using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Data;
using System.Security.Cryptography;

namespace Desktop3
{
    internal class MyClass
    {
        // MD5 is fine for checksums and integrity checks, but it is broken
        // for security: never use it to hash passwords or anything that must
        // resist attackers. Use a salted, slow KDF (e.g. PBKDF2, bcrypt,
        // Argon2) for passwords.
        public static string makeHash(string text)
        {
            return string.Join("", MD5.Create().ComputeHash(Encoding.UTF8.GetBytes(text)).Select(s => s.ToString("x2")));
        }
    }
}
